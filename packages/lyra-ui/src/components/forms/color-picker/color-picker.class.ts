import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { ModalOpenRequest } from '../../../internal/modal-open-request.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { capturePointer } from '../../../internal/pointer-capture.js';
import { DocumentPointerListener, listenUntilPointerEnd } from '../../../internal/document-pointer.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { live } from 'lit/directives/live.js';
import { guard } from 'lit/directives/guard.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import type { Placement } from '@floating-ui/dom';
import { LyraElement } from '../../../internal/lyra-element.js';
import { FormAssociated, isLiveDisabled } from '../../../internal/form-associated.js';
import { hostAriaLabel, nextId, srOnly } from '../../../internal/a11y.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import {
  deferredPlaceReady as place,
  loadAnchoredOverlayRuntime,
  syncTopLayerRelease,
  topLayerPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { isRtl, rtlAwarePlacement } from '../../../internal/rtl.js';
import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import type { PlaceStrategy } from '../../../internal/positioner.js';
import { PositioningStrategyState, positioningStrategyConverter, resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import {
  activateNonmodalOverlay,
  composedContains,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteRange } from '../../../internal/numbers.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { hasCustomState } from '../../../internal/custom-states.js';
import { swatchKeyTarget } from '../swatch-picker/swatch-keys.js';
import { acquireNativeControlDescription, type NativeControlDescriptionLease } from '../../../internal/native-control-description.js';
import {
  getOwnDataDescriptor,
  readOwnArrayLength,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { checkIcon, eyeIcon } from '../../../internal/icons.js';
import { dispatchNativeInputEvent } from '../../../internal/native-event-relay.js';
import {
  cssColor,
  formatColor,
  hsva,
  parseColor,
  withAlphaFormat,
  type LyraColorHsva,
  type LyraColorPickerFormat,
  type LyraColorPickerOutputFormat,
} from './color-core.js';
import { sizes } from '../../../internal/sizes.styles.js';
import type { LyraFrame, LyraLabelPlacement, LyraSize } from '../../../internal/variants.js';
import { styles } from './color-picker.styles.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_colorPicker, LYRA_DEFAULT_colorPickerCurrentValue, LYRA_DEFAULT_colorPickerEyeDropper, LYRA_DEFAULT_colorPickerHue, LYRA_DEFAULT_colorPickerHueValue, LYRA_DEFAULT_colorPickerOpacity, LYRA_DEFAULT_colorPickerOpacityValue, LYRA_DEFAULT_colorPickerSaturationBrightness, LYRA_DEFAULT_colorPickerSaturationBrightnessValue, LYRA_DEFAULT_colorPickerSwatch, LYRA_DEFAULT_colorPickerSwatches, LYRA_DEFAULT_colorPickerToggleFormat, LYRA_DEFAULT_colorPickerValueField } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type {
  LyraColorHsva,
  LyraColorPickerFormat,
  LyraColorPickerOutputFormat,
} from './color-core.js';
export type { PlaceStrategy };

const COLOR_FORMAT = literalSetConverter<LyraColorPickerFormat>(['hex', 'rgb', 'hsl', 'hsv'], 'hex');
/** Case-insensitive; the `*a` spellings (`rgba`) name the base format, with alpha from `opacity`. */
const normalizeColorFormat = (value: unknown): LyraColorPickerFormat =>
  COLOR_FORMAT.normalize(typeof value === 'string' ? value.toLowerCase().replace(/a$/, '') : value);

/** A predefined palette entry. `label` becomes the swatch's accessible name; without one the
 *  raw colour string is announced instead. */
export interface LyraColorPickerSwatch {
  color: string;
  label?: string | undefined;
  /**
   * Marks this swatch non-actionable: it renders a genuinely disabled `<button>` (no tab stop, no
   * hover/press affordance) and clicking it commits nothing. Independent of the whole control's own
   * `disabled`/`effectiveDisabled` -- this swatch alone stays inert even while every other swatch
   * remains pickable. Omitted or `false` leaves the swatch fully actionable.
   */
  disabled?: boolean | undefined;
  /** Optional decorative custom shape rendered in place of the plain filled circle -- e.g. a gem
   *  or a status glyph. Its rendered subtree is inert and aria-hidden, matching
   *  `<lr-swatch-picker>`'s identical `SwatchPickerItem.icon` field. */
  icon?: unknown;
}

/** Arrow-key step, in percent/degrees. Shift or PageUp/PageDown multiplies it by
 *  {@link LARGE_STEP_MULTIPLIER}. */
const SMALL_STEP = 1;
/** How much larger a large step is than a plain arrow step. */
const LARGE_STEP_MULTIPLIER = 10;
const PAGE_KEYS: Readonly<Record<string, string>> = { PageUp: 'ArrowUp', PageDown: 'ArrowDown' };
/** The order the format toggle cycles through. */
const FORMAT_CYCLE: LyraColorPickerFormat[] = ['hex', 'rgb', 'hsl', 'hsv'];
const MAX_COLOR_PICKER_SWATCHES = 512;
/** A palette entry with its colour parsed once, so rendering never re-parses it. */
interface ProjectedSwatch extends LyraColorPickerSwatch {
  readonly parsed: LyraColorHsva | null;
  readonly css: string;
  readonly hexa: string;
}
const EMPTY_COLOR_PICKER_SWATCHES: readonly ProjectedSwatch[] = Object.freeze([]);

function projectedSwatch(entry: LyraColorPickerSwatch, ownerDocument?: Document): ProjectedSwatch {
  const parsed = parseColor(entry.color, ownerDocument);
  return Object.freeze({
    ...entry,
    parsed,
    css: parsed ? cssColor(parsed) : '',
    hexa: parsed ? formatColor(parsed, 'hexa') : '',
  });
}

function projectColorPickerSwatches(value: unknown, ownerDocument?: Document): readonly ProjectedSwatch[] {
  try {
    if (typeof value === 'string') {
      return Object.freeze(
        value
          .split(';')
          .slice(0, MAX_COLOR_PICKER_SWATCHES)
          .flatMap((entry) => {
            const color = entry.trim();
            return color ? [projectedSwatch({ color }, ownerDocument)] : [];
          }),
      );
    }
    if (!Array.isArray(value)) return EMPTY_COLOR_PICKER_SWATCHES;
    const length = readOwnArrayLength(value);
    if (length === undefined) return EMPTY_COLOR_PICKER_SWATCHES;
    const swatches: ProjectedSwatch[] = [];
    for (let index = 0; index < Math.min(length, MAX_COLOR_PICKER_SWATCHES); index += 1) {
      const entry = getOwnDataDescriptor(value, String(index));
      if (entry === MISSING_OWN_DATA_DESCRIPTOR || entry === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
      if (typeof entry.value === 'string') {
        const color = entry.value.trim();
        if (color) swatches.push(projectedSwatch({ color }, ownerDocument));
        continue;
      }
      if (entry.value === null || typeof entry.value !== 'object' || Array.isArray(entry.value)) continue;
      const color = getOwnDataDescriptor(entry.value, 'color');
      const label = getOwnDataDescriptor(entry.value, 'label');
      const disabled = getOwnDataDescriptor(entry.value, 'disabled');
      const icon = getOwnDataDescriptor(entry.value, 'icon');
      if (
        color === MISSING_OWN_DATA_DESCRIPTOR ||
        color === UNSAFE_OWN_DATA_DESCRIPTOR ||
        typeof color.value !== 'string' ||
        color.value.trim() === ''
      )
        continue;
      const labelValue = label === MISSING_OWN_DATA_DESCRIPTOR || label === UNSAFE_OWN_DATA_DESCRIPTOR
        ? undefined
        : typeof label.value === 'string' && label.value.trim()
          ? label.value
          : undefined;
      // Optional and lenient, like `label` above: an accessor-backed or wrong-typed `disabled`
      // never invokes the accessor and never marks the swatch disabled -- it is simply omitted,
      // the same fail-open outcome an absent `disabled` already has, rather than dropping the
      // whole swatch the way a malformed REQUIRED `color` does.
      const disabledValue =
        disabled === MISSING_OWN_DATA_DESCRIPTOR ||
        disabled === UNSAFE_OWN_DATA_DESCRIPTOR ||
        typeof disabled.value !== 'boolean'
          ? undefined
          : disabled.value;
      // `icon` is deliberately general Lit content (like `LyraFilterBarOption.icon`/
      // `SwatchPickerItem.icon`), so unlike `label`/`disabled` above it carries no type filter --
      // only the same accessor-rejecting own-data-descriptor guard the other fields use.
      const iconValue =
        icon === MISSING_OWN_DATA_DESCRIPTOR || icon === UNSAFE_OWN_DATA_DESCRIPTOR
          ? undefined
          : icon.value;
      swatches.push(projectedSwatch({
        color: color.value.trim(),
        ...(labelValue === undefined ? {} : { label: labelValue }),
        ...(disabledValue === undefined ? {} : { disabled: disabledValue as boolean }),
        ...(iconValue === undefined ? {} : { icon: iconValue }),
      }, ownerDocument));
    }
    return Object.freeze(swatches);
  } catch {
    return EMPTY_COLOR_PICKER_SWATCHES;
  }
}

/** The subset of the EyeDropper API this component uses, feature-detected at connect. */
interface EyeDropperLike {
  open(options?: { signal?: AbortSignal }): Promise<{ sRGBHex: string }>;
}
type EyeDropperConstructor = new () => EyeDropperLike;

interface ColorPickerDrag {
  pointerId: number;
  track: 'grid' | 'hue' | 'alpha';
  rect: DOMRect;
  rtl: boolean;
  startColor: LyraColorHsva;
  startValue: { readonly value: string; readonly dirty: boolean };
}

function eyeDropperConstructor(ownerWindow: Window | null): EyeDropperConstructor | undefined {
  return (ownerWindow as (Window & { EyeDropper?: EyeDropperConstructor }) | null)?.EyeDropper;
}

export interface LyraColorPickerEventMap {
  'lr-invalid': CustomEvent<null>;
  'lr-input': CustomEvent<{ value: string; previousValue?: string }>;
  input: InputEvent;
  change: Event;
  blur: FocusEvent;
  focus: FocusEvent;
  'lr-change': CustomEvent<{ value: string; previousValue?: string }>;
  /** Cancelable proposal before a swatch, text-entry or eyedropper pick commits. */
  'lr-change-request': CustomEvent<{ value: string; previousValue: string }>;
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
}
class ColorPickerBase extends LyraElement<LyraColorPickerEventMap> {}

/**
 * `<lr-color-picker>` — a form-associated colour picker: a compact swatch trigger that opens a
 * popover with a saturation/brightness grid, a hue slider, an optional alpha slider, a text field
 * accepting any parseable CSS colour, an optional predefined palette, and — where the browser
 * supports it — a screen eyedropper.
 *
 * `value` is always serialized in the active `format` (`hex` by default), so reading it back after
 * any interaction gives a canonical string in exactly one syntax; switching `format`, `opacity`, or
 * `uppercase` re-serializes the same colour rather than reinterpreting it. Input is far more
 * permissive than output: hex (3/4/6/8 digit), `rgb()`/`rgba()`, `hsl()`/`hsla()`,
 * `hsv()`/`hsva()`, CSS colour names, and any other colour syntax the browser itself parses are all
 * accepted. A value that is not a colour at all is kept verbatim rather than being silently
 * replaced, so a consumer's own sentinel survives a round trip.
 *
 * Colour is never the only channel carrying state: the trigger is described by the current value in
 * text, the panel shows it in an editable field, and the selected palette swatch is marked with
 * `aria-checked` plus a check mark rather than a tint alone. The palette is one roving
 * `radiogroup`: a single tab stop, with the arrow keys (Left/Right swap under RTL), Home and End
 * moving to and selecting the next enabled swatch, like `<lr-swatch-picker>`.
 * Pointer drags are reversible previews: a release commits the latest colour, while cancellation,
 * lost capture, disablement, disconnection, or document adoption silently restores the colour and
 * submitted form value that existed before the gesture.
 * Own or fieldset disablement discards an unfinished text draft without committing it and blocks
 * palette/format actions immediately. An enabled text-field blur still commits a valid draft;
 * changing format remains silent. Host-root external descriptions precede local trigger guidance
 * and follow source replacement, removal, reinsertion, reconnection and document adoption.
 * The popup participates in the shared nonmodal overlay stack, so Escape and an outside pointer
 * dismiss it only while it is topmost; closing a newer overlay hands focus back through the
 * manager instead of collapsing every open popup under the same event.
 *
 * A `swatches` entry may also set `disabled`, marking that one palette swatch non-actionable
 * independent of the whole control's own `disabled`: it renders a genuinely disabled `<button>`
 * (no tab stop, no hover/press affordance) and clicking it commits nothing. Omitted or `false`
 * leaves the swatch fully actionable.
 *
 * @customElement lr-color-picker
 * @slot label - Custom label content.
 * @slot hint - Supporting text.
 * @slot error - Custom validation-error content.
 * @event {InputEvent} input - Native-style composed event, fired for every colour preview during an interaction.
 *   Canceling a pointer gesture silently restores its pre-gesture value without another event.
 * @event {Event} change - Native-style composed event, fired once an interaction commits (pointer release,
 *   key release, swatch click, text entry, eyedropper result).
 * @event lr-change - Shoelace-compatible commit alias carrying the newly serialized value;
 *   emitted alongside native `change`. `previousValue` is the value before the gesture.
 * @event lr-input - Shoelace-compatible edit alias, emitted alongside each native `input` event with `detail: { value, previousValue }`.
 * @event lr-change-request - A swatch click, a text entry or an eyedropper result is
 *   about to change the value; `detail: { value, previousValue }` carries the proposed serialized
 *   colour while `value` still holds the current one. Cancelable: `preventDefault()` keeps the
 *   current colour and none of `input`/`lr-input`/`change`/`lr-change` follow. A listener may
 *   resolve it by assigning `value` itself, which supersedes the proposal (a same-value write
 *   included). Re-picking the current colour, programmatic writes, and the continuous pointer and
 *   keyboard gestures (which preview through `input` as they move) emit no request.
 * @event lr-show - The colour panel is about to open, however `open` became true. Cancelable —
 *   `preventDefault()` leaves it closed. Initial markup, disconnect cleanup, and a close forced
 *   by disablement apply without emitting this request event.
 * @event {CustomEvent<null>} lr-after-show - The colour panel finished opening. There is no animated
 *   delay: it follows `lr-show` once the popup panel is placed, or in the same update when `inline`.
 * @event lr-hide - The colour panel is about to close. Cancelable on the same terms as
 *   `lr-show`.
 * @event {CustomEvent<null>} lr-after-hide - The colour panel finished closing; follows `lr-hide` in the
 *   same update.
 * @event {FocusEvent} focus - Native-constructor relay when focus enters an internal control;
 *   bubbling and composed across the shadow boundary.
 * @event {FocusEvent} blur - Native-constructor relay when focus leaves the internal controls.
 * @event lr-invalid - The color picker failed a validity check; cancelable. Calling
 *   `preventDefault()` also cancels the native `invalid` event it aliases, suppressing the
 *   browser's own validation bubble and `reportValidity()`'s focus/scroll.
 * @method show - `show(): void` — opens the popup unless disabled or readonly; inline visibility is unchanged.
 * @method hide - `hide(): void` — closes the popup and returns focus to the trigger; inline
 *   visibility is unchanged.
 * @method getFormattedValue - `getFormattedValue(format?: LyraColorPickerOutputFormat): string` —
 *   the current colour in any of the eight supported formats, independent of `format`/`opacity`.
 * @method getHexString - `getHexString(hue, saturation, brightness, alpha?): string` — converts
 *   percent-scaled HSV(A) channels to a hex string; `alpha` defaults to 100.
 * @csspart base - Permanent compatibility name on the same field wrapper as `color-picker`.
 * @csspart color-picker - The field wrapper. It is the same node as `base` and `form-control`.
 * @csspart form-control - The field wrapper. It is the same node as `base` and `color-picker`.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of a taller field.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Font-size floor of the editable text
 *   surface under a coarse or hover-less pointer, which stops mobile Safari zooming on focus. `0px`
 *   disables it.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=inherit] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=var(--lr-color-text)] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default the picker row gap, `--lr-color-picker-gap` (`var(--lr-space-xs)`)).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @csspart form-control-label - The label. It also carries the `label` compatibility name.
 * @csspart label - Permanent compatibility name on the same label as `form-control-label`.
 * @csspart trigger-container - The row wrapping the trigger.
 * @csspart form-control-input - Web Awesome-named alias on the same row as `trigger-container`.
 * @csspart trigger - The swatch button that opens the panel.
 * @csspart panel - The positioned popover surface.
 * @csspart grid - The saturation/brightness grid.
 * @csspart grid-handle - The grid's draggable, keyboard-operable handle.
 * @csspart slider - Both the hue and opacity sliders.
 * @csspart slider-handle - Both slider handles.
 * @csspart hue-slider - The hue slider. Also carries the `slider` token.
 * @csspart hue-slider-handle - The hue slider's handle. Also carries the `slider-handle` token.
 * @csspart opacity-slider - The opacity slider, rendered only when `opacity` is set. Also carries
 *   the `slider` token.
 * @csspart opacity-slider-handle - The opacity slider's handle. Also carries the `slider-handle`
 *   token.
 * @csspart preview - The current-colour preview beside the sliders.
 * @csspart input - The text field holding the serialized value.
 * @csspart format-button - The format-cycling button.
 * @csspart format-button__base - Alias for the format button's interactive base.
 * @csspart format-button__button - Web Awesome-named alias on the same node as `format-button`.
 * @csspart format-button__start - Web Awesome start-adornment container.
 * @csspart format-button__prefix - Shoelace alias for `format-button__start`.
 * @csspart format-button__label - The visible format abbreviation.
 * @csspart format-button__end - Web Awesome end-adornment container.
 * @csspart format-button__suffix - Shoelace alias for `format-button__end`.
 * @csspart format-button__caret - Reserved caret container.
 * @csspart eyedropper-button - The screen-eyedropper button, rendered only where the EyeDropper API
 *   exists.
 * @csspart eye-dropper-button - Shoelace alias for `eyedropper-button`.
 * @csspart eyedropper-button__base - Web Awesome alias for the eyedropper button's base.
 * @csspart eye-dropper-button__base - Shoelace alias for the eyedropper button's base.
 * @csspart eyedropper-button__button - Web Awesome-named alias on the same node as `eyedropper-button`.
 * @csspart eyedropper-button__start - Web Awesome start-adornment container.
 * @csspart eye-dropper-button__prefix - Shoelace alias for `eyedropper-button__start`.
 * @csspart eyedropper-button__label - The localized, visually hidden button label.
 * @csspart eye-dropper-button__label - Shoelace alias for `eyedropper-button__label`.
 * @csspart eyedropper-button__end - Web Awesome end-adornment container.
 * @csspart eye-dropper-button__suffix - Shoelace alias for `eyedropper-button__end`.
 * @csspart eyedropper-button__caret - Reserved caret container.
 * @csspart eye-dropper-button__caret - Shoelace alias for `eyedropper-button__caret`.
 * @csspart swatches - The predefined-palette container, rendered only when `swatches` is non-empty.
 * @csspart swatch - A single palette swatch. The active one is `[part~='swatch-selected']`. Renders
 *   a genuine `disabled` `<button>` while that swatch's own entry sets `disabled`.
 * @csspart swatch-selected - Token added to the swatch matching the current value.
 * @csspart swatch-check - The check-mark icon rendered inside the selected swatch.
 * @csspart swatch-icon - A palette entry's optional decorative icon, inert and `aria-hidden`.
 * @csspart hint - Supporting text.
 * @csspart error - The validation message.
 * @cssprop [--lr-color-picker-swatch-size=var(--lr-form-control-height,var(--lr-size-2-5rem))] -
 *   The centered visible swatch's inline and block size. The interactive trigger stays at least
 *   `--lr-icon-button-size`; larger swatch tiers expand it. The value reads the shared
 *   form-control height ladder, so the visible swatch follows neighbouring field density.
 * @cssprop [--lr-color-picker-gap=var(--lr-space-xs)] - Gap between field chrome and panel rows.
 * @cssprop [--lr-color-picker-radius=var(--lr-radius)] - Trigger, grid, and panel corner radius.
 * @cssprop [--lr-color-picker-padding=var(--lr-space-s)] - Padding of the editor panel
 *   (`[part="panel"]`). An inline `frame="plain"` picker reads it too, with `0` as its fallback.
 * @cssprop [--lr-color-picker-border-color=var(--lr-color-border)] - Resting trigger border color.
 * @cssprop [--lr-color-picker-hover-border-color=var(--lr-color-brand)] - Hover border color.
 * @cssprop [--lr-color-picker-invalid-border-color=var(--lr-form-control-invalid-border-color,var(--lr-color-danger))] - Text field border while a rejected entry is kept.
 * @cssprop [--lr-form-control-focus-shadow=none] - The shared field focus halo, painted as a
 * `box-shadow` on the trigger while it is focused. One name for every field-shaped control in the
 * library, so a halo is configured once rather than per component. Additive: the focus outline is
 * the accessibility answer to focus and is never replaced by it.
 * @cssprop [--lr-color-picker-selected-border-color=var(--lr-color-brand)] - Border of the selected
 * palette swatch.
 * @cssprop [--lr-color-picker-selected-check-color=var(--lr-color-surface)] - Checkmark color on
 * the selected palette swatch.
 * @cssprop [--lr-color-picker-grid-inline-size=var(--lr-size-15rem)] - Saturation/brightness grid width.
 * @cssprop [--lr-color-picker-grid-block-size=var(--lr-size-8rem)] - Saturation/brightness grid height.
 * @cssprop [--lr-color-picker-grid-handle-size=var(--lr-size-1rem)] - Diameter of the grid handle.
 * @cssprop [--lr-color-picker-slider-block-size=var(--lr-size-0-75rem)] - Thickness of the visible
 *   hue/opacity ramp. The slider's own pointer target stays floored at 24px regardless.
 * @cssprop [--lr-color-picker-slider-handle-size=var(--lr-size-1-25rem)] - Diameter of a slider handle.
 * @cssprop [--lr-color-picker-palette-swatch-size=var(--lr-size-1-5rem)] - Size of a palette swatch.
 * @cssprop [--lr-color-picker-swatch-disabled-opacity=var(--lr-opacity-disabled)] - Opacity of a palette swatch whose own entry sets `disabled`.
 * @cssprop --grid-width - Upstream alias for `--lr-color-picker-grid-inline-size`.
 * @cssprop --grid-height - Upstream alias for `--lr-color-picker-grid-block-size`.
 * @cssprop --grid-handle-size - Upstream alias for `--lr-color-picker-grid-handle-size`.
 * @cssprop --slider-height - Upstream alias for `--lr-color-picker-slider-block-size`.
 * @cssprop --slider-handle-size - Upstream alias for `--lr-color-picker-slider-handle-size`.
 * @cssprop --swatch-size - Shoelace alias for `--lr-color-picker-palette-swatch-size`.
 * @cssprop [--lr-color-picker-checker-color=var(--lr-color-border)] - Tint of the alpha checkerboard.
 * @cssprop [--lr-color-picker-checker-size=var(--lr-size-0-5rem)] - Cell size of the alpha checkerboard.
 * @cssprop --lr-color-picker-hue-stops - The hue ramp's own gradient stops, shared by the hue
 *   slider in both text directions. Defaults to the six-stop sRGB hue wheel.
 * @cssprop --lr-color-picker-swatch-color - The live colour painted on the trigger, preview, slider
 *   handles, and palette swatches. Rewritten on every render, so it reports state rather than
 *   accepting configuration.
 * @cssprop --lr-color-picker-grid-hue - The saturation/brightness grid's fully-saturated base hue.
 *   Rewritten on every render, like `--lr-color-picker-swatch-color`.
 * @cssprop --lr-color-picker-opacity-gradient - The opacity slider's transparent-to-opaque ramp,
 *   built from the current colour and text direction. Rewritten on every render.
 * @cssprop [--lr-form-control-required-content=' *'] - The required-field marker rendered after the
 * label. Set it to `''` to suppress the marker, or to any other quoted string (`' (required)'`, a
 * localized word) to replace it. Caller-supplied content, so it is never localized here.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Color of that marker,
 * retunable without touching any other danger-coloured surface.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * marker.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 * on the picker panel.
 * @cssprop [--lr-overlay-border=var(--lr-color-border)] - Shared floating-surface edge colour, on
 * the picker panel. Unlike a floating panel's decorative edge, it defaults to
 * the control tier: this popup belongs to the control it opens from.
 * @cssprop --lr-overlay-radius - Shared floating-surface corner radius, read by the picker panel only as
 * the middle arm of `--lr-color-picker-radius`, which still wins when set. Left unset, the picker panel keeps
 * this component's own radius default instead of the overlay family's `var(--lr-radius-container)`,
 * so it keeps matching the trigger.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored surface.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for
 *   {@link positioningStrategy}/`hoist`, read from computed style when the panel is
 *   (re)positioned. Set it once on `:root`, a theme, or one clipping ancestor to change every
 *   unset color picker beneath it instead of authoring `positioning-strategy`/`hoist` on each
 *   instance; an explicit value on the instance always wins over it.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set. Style with `lr-color-picker:state(required)`.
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
export class LyraColorPicker extends FormAssociated(ColorPickerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    colorPicker: LYRA_DEFAULT_colorPicker,
    colorPickerCurrentValue: LYRA_DEFAULT_colorPickerCurrentValue,
    colorPickerEyeDropper: LYRA_DEFAULT_colorPickerEyeDropper,
    colorPickerHue: LYRA_DEFAULT_colorPickerHue,
    colorPickerHueValue: LYRA_DEFAULT_colorPickerHueValue,
    colorPickerOpacity: LYRA_DEFAULT_colorPickerOpacity,
    colorPickerOpacityValue: LYRA_DEFAULT_colorPickerOpacityValue,
    colorPickerSaturationBrightness: LYRA_DEFAULT_colorPickerSaturationBrightness,
    colorPickerSaturationBrightnessValue: LYRA_DEFAULT_colorPickerSaturationBrightnessValue,
    colorPickerSwatch: LYRA_DEFAULT_colorPickerSwatch,
    colorPickerSwatches: LYRA_DEFAULT_colorPickerSwatches,
    colorPickerToggleFormat: LYRA_DEFAULT_colorPickerToggleFormat,
    colorPickerValueField: LYRA_DEFAULT_colorPickerValueField,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraColorPicker>[] {
    return [currentValidityValidator('required', 'disabled', 'readonly', 'value')];
  }
  static override styles = [LyraElement.styles, srOnly, sizes, styles];

  @property() label = '';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true }) labelPlacement: LyraLabelPlacement = 'top';
  @property() hint = '';
  /** Server-rendering hint that the `label` slot is populated before client slot observation. */
  @property({ type: Boolean, attribute: 'with-label', reflect: true }) withLabel = false;
  /** Server-rendering hint that the `hint` slot is populated before client slot observation. */
  @property({ type: Boolean, attribute: 'with-hint', reflect: true }) withHint = false;
  @property({ attribute: 'error-text' }) errorText = '';
  /** Accessible name of the picker, bound to the host's `aria-label` attribute; used instead of the visible `label` when set. */
  @property({ attribute: 'aria-label' }) accessibleLabel = '';
  private _readonly = false;
  /** Forwards native read-only behavior to the internal value field and blocks every other
   *  value-committing affordance (the popup panel opening, the saturation/hue/opacity handles,
   *  palette swatches, the format toggle, the eyedropper, and Enter/blur-driven text commits)
   *  while leaving the trigger and value field focusable, its value selectable/copyable, and its
   *  current value submitted with the form -- mirroring `lr-input`'s `readonly`. The attribute and
   *  validity follow the write itself, so the next render's `aria-invalid` is already current.
   *  @default false */
  @property({ type: Boolean, reflect: true })
  get readonly(): boolean {
    return this._readonly;
  }
  set readonly(next: boolean) {
    const previous = this._readonly;
    this._readonly = Boolean(next);
    if (this._readonly) this.cancelEyeDropper();
    // The platform answers `willValidate` from the attribute, so reflect before revalidating; the
    // render that follows then reads current validity states.
    this.toggleAttribute('readonly', this._readonly);
    this.updateValidity();
    this.syncValidityStates();
    this.requestUpdate('readonly', previous, { reflect: false });
  }
  /** Visible-swatch size — the library-wide `2xs`–`xl` ladder shared with `lr-input`/`lr-select`.
   *  The interactive trigger retains the shared `--lr-icon-button-size` minimum target even when
   *  the visible swatch is denser. The Web Awesome / Shoelace spellings `small`/`medium`/`large`
   *  are accepted for `s`/`m`/`l`, so a migration is a tag rename with no attribute rewrite. */
  @property({ reflect: true }) size: LyraSize = 'm';
  private _format: LyraColorPickerFormat = 'hex';
  /** Output format for `value`: `hex`, `rgb`, `hsl` or `hsv`, matched case-insensitively (`rgba`
   *  and the other `*a` spellings name the base format; alpha comes from `opacity`). Anything else
   *  is `hex`. Input is always parsed permissively regardless of this.
   * @default 'hex'
   */
  @property({ converter: { fromAttribute: normalizeColorFormat } })
  get format(): LyraColorPickerFormat {
    return this._format;
  }
  set format(next: LyraColorPickerFormat) {
    const old = this._format;
    this._format = normalizeColorFormat(next);
    this.requestUpdate('format', old);
  }
  /** Enables the alpha channel: an opacity slider, and an alpha-carrying serialized value. */
  @property({ type: Boolean }) opacity = false;
  /** Serializes `value` in upper case (`#FF0000` rather than `#ff0000`). */
  @property({ type: Boolean }) uppercase = false;
  /** Predefined palette (the first 512 entries). A `;`-separated string, an array of colour
   *  strings, or an array of `{ color, label }` objects. Every colour the picker can parse is
   *  accepted. A blank object label is treated as absent so the localized raw-colour
   *  accessible-name fallback remains. */
  @property() swatches: string | string[] | LyraColorPickerSwatch[] = '';
  /** Removes the button that cycles between formats. */
  @property({ type: Boolean, attribute: 'without-format-toggle' }) withoutFormatToggle = false;
  /** Shoelace spelling for `withoutFormatToggle`; either property removes the same button. */
  @property({ type: Boolean, attribute: 'no-format-toggle', reflect: true }) noFormatToggle = false;
  /** Renders the full picker panel in normal flow instead of behind a popup trigger. */
  @property({ type: Boolean, reflect: true }) inline = false;
  /** Container treatment of the `inline` panel — the shared `frame` vocabulary, not a fill.
   *  `'card'` (the default) keeps the padded, filled, bordered panel; `'plain'` removes the
   *  background and border and drops the padding (still
   *  settable through `--lr-color-picker-padding`), for an inline picker placed inside a surface
   *  that already frames it, such as an `lr-popover`, a card or a drawer. The popup panel always
   *  keeps its overlay frame. */
  @property({ reflect: true }) frame: LyraFrame = 'card';
  private readonly strategy = new PositioningStrategyState(this);
  /**
   * CSS positioning scheme the popup panel is laid out with -- the same property, spelled the same
   * way, as on `<lr-popover>`, `<lr-dropdown>` and `<lr-select>`. `absolute` (this control's
   * mirrored default) keeps the panel in the component's local scrolling context; `fixed` escapes
   * most clipping ancestors, and escapes transformed, filtered or contained ancestors by promoting
   * the panel into the browser top layer where the native Popover API exists (otherwise, as
   * before, such an ancestor contains and clips it). An unsupported value resolves back to the
   * default. Changes apply live
   * while open.
   * This property reports only the instance's own authored value (or the mirrored default); the
   * panel is actually placed with the `--lr-positioning-strategy` cascading custom property
   * honored ahead of that default when the instance itself sets nothing -- see that `@cssprop`.
   * @default 'absolute'
   */
  @property({
    attribute: 'positioning-strategy',
    reflect: true,
    converter: positioningStrategyConverter,
  })
  get positioningStrategy(): PlaceStrategy {
    return this.strategy.value;
  }
  set positioningStrategy(next: PlaceStrategy) {
    this.strategy.set(next);
  }
  /**
   * Retained boolean alias of {@link positioningStrategy}: `hoist` is exactly
   * `positioningStrategy === 'fixed'`, and writing either spelling updates the other so the two
   * attributes can never disagree in the DOM. It is this control's established name (and
   * Shoelace's own spelling on `sl-color-picker`), so it keeps working indefinitely; prefer
   * `positioning-strategy` in new code, which reads the same on every anchored surface.
   * @default false
   */
  @property({ type: Boolean, reflect: true })
  get hoist(): boolean {
    return this.strategy.hoist;
  }
  set hoist(next: boolean) {
    this.strategy.setHoist(next);
  }

  /**
   * Shows the open panel in the browser top layer wherever the native Popover API exists, so it
   * paints above every page layer whatever the stacking contexts around it. Use it inside a fixed
   * or sticky header, toolbar or rail with its own `z-index` that a sibling surface stacked higher
   * would otherwise cover: such an ancestor is only a stacking context, not a containing block, so
   * the automatic top-layer escape never applies, and no `z-index` on the panel can lift it out of
   * that ancestor's context. While set, the panel is placed with the `fixed` strategy whatever
   * `positioning-strategy` resolves to; no DOM node moves, so anchoring, RTL placement, focus and
   * Escape are unchanged. It leaves the top layer once the panel closes. Stacking contexts are
   * deliberately not detected automatically. Without native Popover API support the panel keeps
   * its ordinary `z-index` stacking. Has no effect with `inline`. Same contract as
   * `<lr-select>`'s `top-layer`. Changes apply live while open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Whether the last placement forced the top layer, so turning `topLayer` off demotes. */
  private placedTopLayer?: boolean;

  /** Preferred panel placement; the resolved side still flips to stay in the viewport. */
  @property({ reflect: true, converter: declaredDefaultConverter('bottom-start') })
  placement: Placement = 'bottom-start';

  private _open = false;
  private readonly openRequest = new ModalOpenRequest();
  private openingFocus?: () => boolean;
  /** Whether the popup is open. Its editor is mounted while open or inline. */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next) && !isLiveDisabled(this) && !this.readonly;
    if (this.openRequest.coalesce(normalized)) return;
    if (normalized === this._open) {
      if (next && !normalized) this.removeAttribute('open');
      return;
    }
    // The veto point sits in the setter because the setter is the one funnel every path uses --
    // `show()`/`hide()`, the trigger toggle, a direct `el.open = true`, and the reflected
    // attribute all land here, and here the transition has not happened yet. Three paths are
    // deliberately not vetoable: initial declarative markup (no transition to veto), a disconnect
    // (the element is already gone), and a disablement-forced close (a disabled control must not
    // be held open by a listener).
    if (!this.hasRenderedOnce || !this.isConnected) {
      this.applyOpenState(normalized);
      return;
    }
    this.openRequest.begin(normalized);
    const request = this.emit(normalized ? 'lr-show' : 'lr-hide', null, { cancelable: true });
    const superseded = this.openRequest.superseded(normalized);
    this.openRequest.finish();
    if (!this.isConnected || superseded || request.defaultPrevented || (normalized && (isLiveDisabled(this) || this.readonly))) {
      // A veto reached through the reflected attribute would otherwise leave `open` present on an
      // element whose property says closed.
      this.toggleAttribute('open', this._open);
      return;
    }
    this.applyOpenState(normalized);
  }

  private applyOpenState(next: boolean): void {
    const old = this._open;
    this.openingFocus = next ? captureFocusContinuity(this) : undefined;
    this._open = next;
    this.requestUpdate('open', old);
  }

  private readonly slotPresence = new SlotPresenceController(this);
  @state() private hasEyeDropper = false;
  @state() private color: LyraColorHsva = hsva(0, 0, 0, 1);
  /** Set by the `value` setter; consumed once per update cycle by `willUpdate()`. Parsing is
   *  deferred so a declarative `value` attribute is interpreted with the `format`/`opacity`/
   *  `uppercase` attributes that arrive alongside it, whatever order they land in. */
  private valueNeedsParse = false;
  private pendingInput: string | undefined;
  /** Whether the draft in `pendingInput` was committed and could not be parsed as a color. */
  @state() private inputRejected = false;
  private localDescriptionIds = '';
  private externalDescriptionLease?: NativeControlDescriptionLease;


  private syncExternalDescription(): void {
    const target = this.isConnected ? this.triggerEl() : null;
    if (!target) {
      this.releaseExternalDescription();
      return;
    }
    if (this.externalDescriptionLease) this.externalDescriptionLease.update(target);
    else this.externalDescriptionLease = acquireNativeControlDescription(this, target, () => this.localDescriptionIds);
  }

  private releaseExternalDescription(): void {
    this.externalDescriptionLease?.release();
    this.externalDescriptionLease = undefined;
  }

  private labelId = nextId('color-picker-label');
  private valueTextId = nextId('color-picker-value');
  private triggerId = nextId('color-picker-trigger');
  private panelId = nextId('color-picker-panel');

  /** Which control a pointer drag is currently steering, plus the box it maps onto. */
  private drag?: ColorPickerDrag;
  /** Exact realm carrying the active drag listeners, retained across adoption for symmetric cleanup. */
  private releaseDragListeners?: () => void;
  private dragChanged = false;
  private keyboardStartValue?: string;
  private cleanupPositioner?: DeferredOperationHandle;
  private overlayHandle?: OverlayHandle;
  private restoreFocusOnClose = true;
  private readonly lightDismiss = new DocumentPointerListener(this, (event) => this.onDocumentPointerDown(event));
  private eyeDropperAbort?: AbortController;
  private eyeDropperGeneration = 0;
  private suppressDisconnectedClose = false;
  /** Bit 1 announces opening; bit 2 moves initial focus after placement settles. */
  private pendingPlacementEffects = 0;
  private interactionGeneration = 0;
  private hasRenderedOnce = false;

  constructor() {
    super();
    new GlassScrollLayer(this, '[part~="panel"]', () => !this.inline && this.open);
    // Removing the focused editor can dispatch focusout while Lit is committing the close.
    this.addEventListener('focusout', () => queueMicrotask(() => this.requestUpdate()));
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncExternalDescription();
    const seedEnvironmentState = (): void => {
      this.hasEyeDropper = !!eyeDropperConstructor(this.ownerDocument.defaultView);
    };
    if (this.hasUpdated) seedEnvironmentState();
    else this.seedFirstRenderState(seedEnvironmentState);
  }

  override disconnectedCallback(): void {
    this.releaseExternalDescription();
    // A disconnect/reconnect cycle (drag-and-drop reparenting, a virtualized list reordering)
    // otherwise leaves the panel rendered open at a stale, frozen position. Assigned through the
    // setter so the reflected `open` attribute is cleared too, then torn down immediately rather
    // than waiting for the scheduled update.
    this.suppressDisconnectedClose = this.open;
    this.open = false;
    this.teardownOverlay(false);
    this.cancelEyeDropper();
    this.interactionGeneration += 1;
    this.keyboardStartValue = undefined;
    this.cancelDrag();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.releaseExternalDescription();
    if (this.isConnected && this.hasUpdated) this.syncExternalDescription();
    this.keyboardStartValue = undefined;
    this.hasEyeDropper = !!eyeDropperConstructor(this.ownerDocument.defaultView);
    // Adoption can occur while already disconnected, in which case no new disconnected callback
    // runs. Defensively retire resources retained from the previous realm either way.
    this.cancelDrag();
    this.cancelEyeDropper();
  }

  override get value(): string {
    return super.value;
  }

  override set value(next: string | null) {
    // A consumer assignment is authoritative. Retire any pointer transaction without restoring
    // its older checkpoint, or a later capture-loss event could overwrite the assigned value.
    this.endDrag();
    this.cancelEyeDropper();
    // Likewise a held slider key: its keyup must not commit a value the consumer replaced.
    this.keyboardStartValue = undefined;
    super.value = next ?? '';
    markVetoGuardWrite(this.changeGuard);
    this.valueNeedsParse = true;
    // An assigned value supersedes a typed draft, rejected or not.
    this.clearDraftInput();
  }

  /** Discards the text field's typed draft and its rejection flag together. */
  private clearDraftInput(): void {
    // The draft itself is not reactive: discarding it re-renders the field even when the value and
    // the working colour stay the same.
    if (this.pendingInput !== undefined) this.requestUpdate();
    this.pendingInput = undefined;
    this.inputRejected = false;
  }

  /** Disables the control and retires any pending screen-color selection.
   *  @default false */
  override get disabled(): boolean {
    return super.disabled;
  }

  override set disabled(next: boolean) {
    if (next) this.cancelEyeDropper();
    super.disabled = next;
  }

  /** The element the browser's validation message points at: the first internal control that takes
   *  focus (read-only), or `null` before the first render. */
  get validationTarget(): HTMLElement | null {
    // The anchor is the form mixin's internal hook, absent from its public type.
    return (this as unknown as { [VALIDITY_ANCHOR](): HTMLElement | null })[VALIDITY_ANCHOR]();
  }

  /** A reset form is pristine again: a half-typed or rejected text draft is discarded with it. */
  override formResetCallback(): void {
    super.formResetCallback();
    this.clearDraftInput();
    this.requestUpdate();
  }

  /** True while Lit runs this element's update and `updated()` hooks. */
  private inUpdateCycle = false;

  protected override performUpdate(): void {
    this.inUpdateCycle = true;
    try {
      super.performUpdate();
    } finally {
      this.inUpdateCycle = false;
    }
  }

  /** `aria-invalid` renders from the interaction flag, which a failed form submission also sets.
   *  Closing the panel removes a focused editor, whose `focusout` can set the flag while this
   *  element is still committing; that change re-renders right after the cycle instead. */
  protected override interactionChanged(): void {
    super.interactionChanged();
    if (this.inUpdateCycle) queueMicrotask(() => this.requestUpdate());
    else this.requestUpdate();
  }

  override formDisabledCallback(disabled: boolean): void {
    if (disabled) this.cancelEyeDropper();
    super.formDisabledCallback(disabled);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const formatChanged =
      changed.has('format') || changed.has('opacity') || changed.has('uppercase');
    if (formatChanged) {
      this.cancelDrag();
      // The field re-renders in the new format; a draft typed against the old one is superseded.
      this.clearDraftInput();
    }
    // `disabled`/`readonly` can flip (directly, or through an ancestor fieldset) while the panel
    // is already showing; the open-guard in the setter only covers the opening direction.
    if (isLiveDisabled(this) || this.readonly) {
      if (this.open) this.applyOpenState(false);
      this.clearDraftInput();
      this.keyboardStartValue = undefined;
      this.cancelDrag();
    }
    // An abandoned half-typed or rejected entry must not reappear the next time the panel opens.
    if (changed.has('open') && !this.open) this.clearDraftInput();
    if (!this.valueNeedsParse && !formatChanged) return;
    const shouldReserialize = formatChanged;
    if (this.valueNeedsParse) {
      this.valueNeedsParse = false;
      const parsed = parseColor(super.value, this.ownerDocument);
      if (parsed) {
        this.color = parsed;
        this.writeSerializedValue(true);
        return;
      }
      // An empty value (a cleared field, or a reset to an empty default) returns the working
      // colour to the black every empty picker starts at; a non-colour sentinel keeps it.
      if (super.value === '') this.color = hsva(0, 0, 0, 1);
    }
    // A value that is not a colour keeps whatever string the consumer supplied; only a format
    // change on an already-understood colour re-serializes.
    if (shouldReserialize && parseColor(super.value, this.ownerDocument) !== null) this.writeSerializedValue(true);
  }

  protected override updated(changed: PropertyValues): void {
    // The mixin's own `updated()` recomputes validity after a `readonly` change. Re-checking it
    // here through `checkValidity()` would dispatch a spurious `invalid`/`lr-invalid` pair.
    super.updated(changed);
    this.syncExternalDescription();
    if (changed.has('open')) {
      const suppressClose = !this.open && this.suppressDisconnectedClose;
      this.suppressDisconnectedClose = false;
      const announceOpen =
        this.open && this.hasRenderedOnce && this.isConnected;
      if (this.open && !this.inline) {
        this.pendingPlacementEffects = announceOpen ? 3 : 2;
        this.activatePanel();
      } else {
        this.pendingPlacementEffects = 0;
        this.teardownOverlay(this.restoreFocusOnClose);
      }
      // A declaratively-open picker must not announce a transition it never made, and a close
      // driven by disconnection has nowhere to dispatch to.
      // `lr-show`/`lr-hide` already fired from the `open` setter, one step earlier, so a listener
      // can still veto the transition; only the settled notifications remain here.
      if (this.hasRenderedOnce && this.isConnected && !suppressClose) {
        if (this.open && this.inline) this.emit('lr-after-show');
        else if (!this.open) this.emit('lr-after-hide');
      }
    }
    // Independent of an `open` change in the same update: a popup closed and made inline at once
    // still carries the positioning and top-layer state of its last popup placement.
    if (changed.has('inline') && this.inline) {
      this.releaseInlinePanelOverlay();
      const announceOpen = !changed.has('open') && (this.pendingPlacementEffects & 1) !== 0;
      if (!changed.has('open')) this.pendingPlacementEffects = 0;
      if (announceOpen) this.emit('lr-after-show');
    } else if (changed.has('inline') && !changed.has('open')) {
      if (this.open) this.activatePanel();
    } else if (
      !changed.has('open') &&
      this.open &&
      !this.inline &&
      (changed.has('placement') ||
        changed.has('topLayer') ||
        changed.has('size') ||
        changed.has('positioningStrategy'))
    ) {
      this.positionPanel();
    }
    this.hasRenderedOnce = true;
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /** Opens the popup panel. A no-op while disabled or readonly; inline visibility is unchanged. */
  show(): void {
    this.open = true;
  }

  /** Closes the popup panel, returning focus to its trigger; inline visibility is unchanged. */
  hide(): void {
    this.open = false;
  }

  /** The current colour in any supported format, independent of `format`/`opacity`; honours `uppercase`. */
  getFormattedValue(
    format: 'hex' | 'hexa' | 'rgb' | 'rgba' | 'hsl' | 'hsla' | 'hsv' | 'hsva' = 'hex',
  ): string {
    return formatColor(this.color, format, this.uppercase);
  }

  /** Generates a hex string from HSV percentages. `alpha` is also percent-scaled and omitted from
   *  the result at 100, matching ordinary six-digit hex notation. */
  getHexString(hue: number, saturation: number, brightness: number, alpha: number = 100): string {
    const normalizedAlpha = finiteRange(alpha, 100, 0, 100);
    return formatColor(
      hsva(hue, saturation, brightness, normalizedAlpha / 100),
      normalizedAlpha < 100 ? 'hexa' : 'hex',
      this.uppercase,
    );
  }

  override click(): void {
    if (isLiveDisabled(this)) return;
    if (this.inline) {
      (this.renderRoot?.querySelector('[part~="input"]') as HTMLInputElement | null)?.click();
    } else {
      this.triggerEl()?.click();
    }
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    if (this.inline) {
      (this.renderRoot?.querySelector('[part~="grid-handle"]') as HTMLElement | null)?.focus(options);
    } else {
      this.triggerEl()?.focus(options);
    }
  }

  override blur(): void {
    const active = shadowFocusTarget(this);
    if (active && typeof (active as Partial<HTMLElement>).blur === 'function') {
      (active as HTMLElement).blur();
    }
  }

  override reportValidity(): boolean {
    const valid = super.reportValidity();
    this.requestUpdate();
    return valid;
  }

  override setCustomValidity(message: string): void {
    super.setCustomValidity(message);
    this.requestUpdate();
  }

  override resetValidity(): void {
    super.resetValidity();
    this.requestUpdate();
  }

  // -------------------------------------------------------------------------
  // Value plumbing
  // -------------------------------------------------------------------------

  private activeFormat(): LyraColorPickerOutputFormat {
    return withAlphaFormat(this.format, this.opacity);
  }

  /** Writes the serialized colour straight through the mixin's own accessor, deliberately
   *  bypassing this class's `value` setter so it is not re-queued for parsing. Canonicalizing an
   *  assigned, default or format-changed value (`preserveDirty`) is not an edit: a pristine
   *  picker keeps following its default `value` attribute and resets. */
  private writeSerializedValue(preserveDirty = false): boolean {
    const serialized = formatColor(this.color, this.activeFormat(), this.uppercase);
    if (serialized === super.value) return false;
    if (preserveDirty) {
      this.restoreLiveValueCheckpoint({ value: serialized, dirty: this.captureLiveValueCheckpoint().dirty });
    } else {
      super.value = serialized;
    }
    return true;
  }

  /**
   * Applies a colour change coming from a user interaction, emitting `input`/`lr-input` only when
   * the serialized value actually moves. The working HSVA is compared component-wise rather than by
   * rendered colour, because hue and saturation are still meaningful while the rendered colour
   * cannot change (a fully desaturated or black colour has a hue the sliders must keep tracking);
   * `value` is compared separately, so those moves reposition the handles without announcing an
   * edit that did not happen.
   */
  private applyColor(next: LyraColorHsva): boolean {
    // A picked colour supersedes whatever the text field held, rejected or not.
    this.clearDraftInput();
    const unchanged =
      next.h === this.color.h &&
      next.s === this.color.s &&
      next.v === this.color.v &&
      next.a === this.color.a;
    if (!unchanged) this.color = next;
    const previousValue = this.value;
    const changed = this.writeSerializedValue();
    if (changed) {
      const detail = { value: this.value, previousValue };
      dispatchNativeInputEvent(this);
      this.emit('lr-input', detail);
    }
    return changed;
  }

  /** Emits the native and migrated commit pair for a completed value-changing interaction. */
  private emitCommit(previousValue: string): void {
    emitValueEvents(this, 'change', { value: this.value, previousValue }, detail => this.emit('lr-change', detail));
  }

  // A listener that answers `lr-change-request` by writing `value` finishes before
  // the built-in commit runs; the guard records that it wrote at all.
  private readonly changeGuard = new VetoWriteGuard();

  /**
   * `applyColor()` plus the commit pair a discrete interaction ends with, behind a cancelable
   * request whenever the serialized value would move.
   */
  private commitColor(next: LyraColorHsva): boolean {
    const previousValue = this.value;
    if (formatColor(next, this.activeFormat(), this.uppercase) === previousValue) return this.applyColor(next);
    let changed = false;
    const expected = formatColor(next, this.activeFormat(), this.uppercase);
    requestThenCommit({
      requestDetail: { value: formatColor(next, this.activeFormat(), this.uppercase), previousValue },
      emitRequest: (detail, init: { cancelable: true }) =>
        this.emit('lr-change-request', detail, init),
      guard: this.changeGuard,
      commit: () => {
        if (!this.isConnected || isLiveDisabled(this) || this.readonly) return;
        changed = this.applyColor(next);
        // An `input` listener that detached, disabled or overwrote the picker superseded the commit.
        if (!changed || !this.isConnected || isLiveDisabled(this) || this.readonly || this.value !== expected) return;
        this.emitCommit(previousValue);
      },
    });
    return changed;
  }

  private swatchSource: unknown;
  private swatchDocument?: Document;
  private projectedSwatches: readonly ProjectedSwatch[] = EMPTY_COLOR_PICKER_SWATCHES;

  private normalizedSwatches(): readonly ProjectedSwatch[] {
    const source = this.swatches;
    const ownerDocument = this.ownerDocument;
    if (source !== this.swatchSource || ownerDocument !== this.swatchDocument) {
      this.swatchSource = source;
      this.swatchDocument = ownerDocument;
      this.projectedSwatches = projectColorPickerSwatches(source, ownerDocument);
    }
    return this.projectedSwatches;
  }

  // -------------------------------------------------------------------------
  // Panel lifecycle
  // -------------------------------------------------------------------------

  private triggerEl(): HTMLButtonElement | null {
    return this.renderRoot?.querySelector('[part~="trigger"]') as HTMLButtonElement | null;
  }

  private panelEl(): HTMLElement | null {
    return this.renderRoot?.querySelector('[part~="panel"]') as HTMLElement | null;
  }

  private positionPanel(): void {
    this.cleanupPositioner?.();
    this.cleanupPositioner = undefined;
    const anchor = this.triggerEl();
    const panel = this.panelEl();
    if (!anchor || !panel) return;
    this.placedTopLayer = syncTopLayerRelease(panel, this.placedTopLayer, this.topLayer);
    const handle = place(anchor, panel, {
      placement: rtlAwarePlacement(this.placement, this),
      ...topLayerPlacement(
        this.topLayer,
        resolveEffectivePositioningStrategy(this, this.strategy.authored, 'absolute'),
      ),
    });
    this.cleanupPositioner = handle;
    void handle.ready.then((positioned) => {
      if (this.cleanupPositioner !== handle || !this.open || this.inline || !this.isConnected) return;
      if (!positioned) {
        this.pendingPlacementEffects = 0;
        this.suppressDisconnectedClose = true;
        this.applyOpenState(false);
        return;
      }
      const effects = this.pendingPlacementEffects;
      this.pendingPlacementEffects = 0;
      if ((effects & 2) && this.openingFocus?.()) this.overlayHandle?.focusInitial();
      if (effects & 1) this.emit('lr-after-show');
    });
  }

  private activatePanel(): void {
    if (!this.isConnected || this.inline) return;
    this.pendingPlacementEffects |= 2;
    this.positionPanel();
    this.restoreFocusOnClose = true;
    this.overlayHandle = activateNonmodalOverlay({
      host: this,
      panel: () => this.panelEl(),
      onEscape: () => this.hide(),
      onBackdrop: () => {
        this.restoreFocusOnClose = false;
        this.hide();
        if (this.open) this.restoreFocusOnClose = true;
      },
      restoreFocusTo: this.triggerEl(),
    });
    this.lightDismiss.bind();
  }

  /** Returns a panel that stays rendered inline to normal flow. */
  private releaseInlinePanelOverlay(): void {
    this.teardownOverlay();
    const panel = this.panelEl();
    panel?.style.removeProperty('position');
    // The panel stays rendered and visible, so it never settles through [hidden]: release a
    // top-layer promotion explicitly or it would stay out of flow. A promotion implies the
    // runtime already resolved, so this lands in a microtask, before paint.
    if (panel?.hasAttribute('data-lr-top-layer')) {
      void loadAnchoredOverlayRuntime().then(
        (runtime) => runtime.releaseTopLayer?.(panel),
        () => undefined,
      );
    }
  }

  private teardownOverlay(restoreFocus = true): void {
    this.cleanupPositioner?.();
    this.cleanupPositioner = undefined;
    this.overlayHandle?.deactivate({ restoreFocus });
    this.overlayHandle = undefined;
    this.lightDismiss.unbind();
    this.restoreFocusOnClose = true;
  }

  private onDocumentPointerDown = (event: Event): void => {
    const target = event.composedPath()[0];
    if (isElementNode(target) && composedContains(this, target)) return;
    if (this.overlayHandle?.isActive()) {
      this.overlayHandle.dismissBackdrop();
      return;
    }
    this.restoreFocusOnClose = false;
    this.hide();
  };

  private onTriggerClick = (): void => {
    if (isLiveDisabled(this)) return;
    this.open = !this.open;
  };

  // -------------------------------------------------------------------------
  // Pointer interaction
  // -------------------------------------------------------------------------

  private beginDrag(event: PointerEvent, track: 'grid' | 'hue' | 'alpha', box: HTMLElement): void {
    const dragWindow = box.ownerDocument.defaultView;
    if (
      !this.isConnected ||
      !dragWindow ||
      isLiveDisabled(this) ||
      this.readonly ||
      this.drag !== undefined ||
      (event.pointerType === 'mouse' && event.button !== 0)
    ) return;
    const rect = box.getBoundingClientRect();
    this.drag = {
      pointerId: event.pointerId,
      track,
      rect,
      rtl: isRtl(this),
      startColor: { ...this.color },
      startValue: this.captureLiveValueCheckpoint(),
    };
    this.dragChanged = false;
    capturePointer(box, event.pointerId);
    this.releaseDragListeners = listenUntilPointerEnd(
      dragWindow,
      (end) => (end.type === 'pointerup' ? this.onPointerUp(end) : this.onPointerCancel(end)),
      { lostCapture: true, extra: { pointermove: (move) => this.onPointerMove(move as PointerEvent) } },
    );
    this.applyPointer(event);
  }

  private applyPointer(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;
    const { rect, rtl, track } = drag;
    const rawX = rect.width === 0 ? 0 : (event.clientX - rect.left) / rect.width;
    const ratioX = finiteRange(rtl ? 1 - rawX : rawX, 0, 0, 1);
    let next: LyraColorHsva;
    if (track === 'grid') {
      const rawY = rect.height === 0 ? 0 : (event.clientY - rect.top) / rect.height;
      const ratioY = finiteRange(rawY, 0, 0, 1);
      next = hsva(this.color.h, ratioX * 100, (1 - ratioY) * 100, this.color.a);
    } else if (track === 'hue') {
      next = hsva(ratioX * 360, this.color.s, this.color.v, this.color.a);
    } else {
      next = hsva(this.color.h, this.color.s, this.color.v, ratioX);
    }
    const changed = this.applyColor(next);
    // A synchronous `input` listener can retire the drag; never mark a gesture that ended.
    if (this.drag === drag) this.dragChanged = changed || this.dragChanged;
  }

  private onPointerMove = (event: PointerEvent): void => {
    if (this.drag?.pointerId !== event.pointerId) return;
    if (isLiveDisabled(this) || this.readonly) {
      // These window-level listeners keep firing for a captured pointer regardless of the
      // `disabled`/`readonly` reflection, so an in-flight drag would otherwise keep mutating
      // `value`.
      this.cancelDrag();
      return;
    }
    this.applyPointer(event);
  };

  private onPointerUp = (event: PointerEvent): void => {
    const drag = this.drag;
    if (drag?.pointerId !== event.pointerId) return;
    if (isLiveDisabled(this) || this.readonly) {
      this.cancelDrag();
      return;
    }
    const previousValue = drag.startValue.value;
    this.applyPointer(event);
    // An `input` listener that assigned `value`, disconnected or disabled the picker retired this
    // gesture; its superseded movement commits nothing.
    if (this.drag !== drag || !this.isConnected || isLiveDisabled(this) || this.readonly) return;
    const changed = this.dragChanged;
    this.endDrag();
    if (changed) this.emitCommit(previousValue);
  };

  // A gesture can end without a pointerup: touch-scroll takeover and palm rejection fire
  // pointercancel, and losing capture fires lostpointercapture. Both end the drag with no commit.
  private onPointerCancel = (event: PointerEvent): void => {
    if (this.drag?.pointerId !== event.pointerId) return;
    this.cancelDrag();
  };

  private cancelDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.endDrag();
    this.color = drag.startColor;
    this.restoreLiveValueCheckpoint(drag.startValue);
    this.valueNeedsParse = false;
  }

  private endDrag(): void {
    this.drag = undefined;
    this.dragChanged = false;
    this.releaseDragListeners?.();
    this.releaseDragListeners = undefined;
  }

  // -------------------------------------------------------------------------
  // Keyboard interaction
  // -------------------------------------------------------------------------

  /** Resolves an arrow key to a signed step along the inline axis, honouring text direction. */
  private inlineStep(event: KeyboardEvent): number | null {
    const rtl = isRtl(this);
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
    const step = SMALL_STEP * (event.shiftKey ? LARGE_STEP_MULTIPLIER : 1);
    if (event.key === forward) return step;
    if (event.key === backward) return -step;
    return null;
  }

  private onGridKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || this.readonly || shouldIgnoreNavigationKey(event)) return;
    const key = PAGE_KEYS[event.key] ?? event.key;
    const step = SMALL_STEP * (event.shiftKey || key !== event.key ? LARGE_STEP_MULTIPLIER : 1);
    const inline = this.inlineStep(event);
    let next: LyraColorHsva | undefined;
    if (inline !== null) next = hsva(this.color.h, this.color.s + inline, this.color.v, this.color.a);
    else if (key === 'ArrowUp') next = hsva(this.color.h, this.color.s, this.color.v + step, this.color.a);
    else if (key === 'ArrowDown') next = hsva(this.color.h, this.color.s, this.color.v - step, this.color.a);
    else if (event.key === 'Home') next = hsva(this.color.h, 0, this.color.v, this.color.a);
    else if (event.key === 'End') next = hsva(this.color.h, 100, this.color.v, this.color.a);
    if (!next) return;
    event.preventDefault();
    this.applyKeyboardColor(next);
  };

  private onHueKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || this.readonly || shouldIgnoreNavigationKey(event)) return;
    const key = PAGE_KEYS[event.key] ?? event.key;
    const step = SMALL_STEP * (event.shiftKey || key !== event.key ? LARGE_STEP_MULTIPLIER : 1);
    const inline = this.inlineStep(event);
    let hue: number | undefined;
    if (inline !== null) hue = this.color.h + inline;
    else if (key === 'ArrowUp') hue = this.color.h + step;
    else if (key === 'ArrowDown') hue = this.color.h - step;
    else if (event.key === 'Home') hue = 0;
    else if (event.key === 'End') hue = 360;
    if (hue === undefined) return;
    event.preventDefault();
    this.applyKeyboardColor(
      hsva(finiteRange(hue, 0, 0, 360), this.color.s, this.color.v, this.color.a),
    );
  };

  private onAlphaKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || this.readonly || shouldIgnoreNavigationKey(event)) return;
    const key = PAGE_KEYS[event.key] ?? event.key;
    const step = (SMALL_STEP * (event.shiftKey || key !== event.key ? LARGE_STEP_MULTIPLIER : 1)) / 100;
    const inline = this.inlineStep(event);
    let alpha: number | undefined;
    if (inline !== null) alpha = this.color.a + inline / 100;
    else if (key === 'ArrowUp') alpha = this.color.a + step;
    else if (key === 'ArrowDown') alpha = this.color.a - step;
    else if (event.key === 'Home') alpha = 0;
    else if (event.key === 'End') alpha = 1;
    if (alpha === undefined) return;
    event.preventDefault();
    this.applyKeyboardColor(hsva(this.color.h, this.color.s, this.color.v, alpha));
  };

  private applyKeyboardColor(next: LyraColorHsva): void {
    const generation = this.interactionGeneration;
    const previousValue = this.value;
    const changed = this.applyColor(next);
    // An `input` listener can synchronously reparent the picker while applyColor() dispatches.
    // Disconnection cancels that interrupted gesture, so do not re-arm its later keyup commit.
    if (generation !== this.interactionGeneration) return;
    if (changed) this.keyboardStartValue ??= previousValue;
  }

  /** One discrete press pairs a keydown (`input`) with a keyup (`change`); OS key repeat re-fires
   *  keydown but still commits only once, matching a pointer drag's shape. */
  private onControlKeyUp = (): void => {
    const previousValue = this.keyboardStartValue;
    if (previousValue === undefined) return;
    this.keyboardStartValue = undefined;
    if (isLiveDisabled(this) || this.readonly) return;
    this.emitCommit(previousValue);
  };

  // -------------------------------------------------------------------------
  // Field / palette / eyedropper
  // -------------------------------------------------------------------------

  private onFieldInput = (event: Event): void => {
    // The text field is a draft editor. Its native composed InputEvent must not escape as if the
    // color-picker's serialized public value changed; commitColor() emits the one public input
    // after parsing succeeds.
    event.stopPropagation();
    if (isLiveDisabled(this) || this.readonly) {
      this.pendingInput = undefined;
      this.requestUpdate();
      return;
    }
    this.pendingInput = (event.target as HTMLInputElement).value;
    this.inputRejected = false;
  };

  private onFieldChange = (event: Event): void => {
    event.stopPropagation();
    const field = event.target as HTMLInputElement;
    if (isLiveDisabled(this) || this.readonly) {
      this.pendingInput = undefined;
      this.requestUpdate();
      return;
    }
    const parsed = parseColor(field.value, this.ownerDocument);
    if (parsed) this.commitColor(parsed);
    // An unparseable, non-empty entry stays visible and flagged instead of silently reverting.
    this.inputRejected = !parsed && field.value.trim() !== '';
    this.pendingInput = this.inputRejected ? field.value : undefined;
    this.requestUpdate();
  };

  private onFieldKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || this.readonly || shouldIgnoreNavigationKey(event)) return;
    if (event.key === 'Escape' && this.inputRejected && this.pendingInput !== undefined) {
      // Escape abandons the rejected draft first; the panel's own Escape stays for the next press.
      event.preventDefault();
      event.stopPropagation();
      this.clearDraftInput();
      return;
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    this.onFieldChange(event);
  };

  private onSwatchClick(swatch: ProjectedSwatch): void {
    if (isLiveDisabled(this) || this.readonly || swatch.disabled) return;
    const parsed = swatch.parsed;
    if (!parsed) return;
    this.commitColor(this.opacity ? parsed : hsva(parsed.h, parsed.s, parsed.v, 1));
  }

  private onFormatClick = (): void => {
    // Cycling the format re-serializes `value`, so it is a value change `readonly` blocks.
    if (isLiveDisabled(this) || this.readonly) return;
    const index = FORMAT_CYCLE.indexOf(this.format);
    this.format = FORMAT_CYCLE[(index + 1) % FORMAT_CYCLE.length]!;
  };

  private onEyeDropperClick = (): void => {
    const ownerWindow = this.ownerDocument.defaultView;
    if (!this.isConnected || !ownerWindow) return;
    const Constructor = eyeDropperConstructor(ownerWindow);
    if (!Constructor || isLiveDisabled(this) || this.readonly) return;
    this.cancelEyeDropper();
    const generation = this.eyeDropperGeneration;
    const controller = new ownerWindow.AbortController();
    this.eyeDropperAbort = controller;
    void new Constructor()
      .open({ signal: controller.signal })
      .then((result) => {
        if (
          controller.signal.aborted ||
          generation !== this.eyeDropperGeneration ||
          !this.isConnected ||
          this.ownerDocument.defaultView !== ownerWindow ||
          isLiveDisabled(this) ||
          this.readonly
        ) return;
        const parsed = parseColor(result?.sRGBHex ?? '', this.ownerDocument);
        if (parsed) this.commitColor(this.opacity ? hsva(parsed.h, parsed.s, parsed.v, this.color.a) : parsed);
      })
      // Dismissing the eyedropper rejects; that is a cancellation, not an error worth surfacing.
      .catch(() => undefined)
      .finally(() => {
        if (generation === this.eyeDropperGeneration) this.eyeDropperAbort = undefined;
      });
  };

  private cancelEyeDropper(): void {
    this.eyeDropperGeneration += 1;
    this.eyeDropperAbort?.abort();
    this.eyeDropperAbort = undefined;
  }

  private onControlFocus = (event: FocusEvent): void => {
    event.stopPropagation();
    const previous = event.relatedTarget;
    if (isElementNode(previous) && this.renderRoot.contains(previous)) return;
    relayNativeEvent(this, event);
  };

  private onControlBlur = (event: FocusEvent): void => {
    event.stopPropagation();
    const next = event.relatedTarget;
    if (isElementNode(next) && this.renderRoot.contains(next)) return;
    relayNativeEvent(this, event);
  };

  private readonly controlFocusListener = {
    capture: true,
    handleEvent: (event: FocusEvent): void => this.onControlFocus(event),
  };

  private readonly controlBlurListener = {
    capture: true,
    handleEvent: (event: FocusEvent): void => this.onControlBlur(event),
  };

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  private formatNumber(value: number): string {
    return getNumberFormat(this.effectiveLocale, { maximumFractionDigits: 0 }).format(value);
  }

  private renderGrid(): TemplateResult {
    const saturation = Math.round(this.color.s);
    const brightness = Math.round(this.color.v);
    return html`<div
      part="grid"
      style=${styleMap({ '--lr-color-picker-grid-hue': cssColor(hsva(this.color.h, 100, 100, 1)) })}
      @pointerdown=${(event: PointerEvent) => this.beginDrag(event, 'grid', event.currentTarget as HTMLElement)}
    >
      <!-- hit-area-exempt: the pointer target is the whole grid box, which is far larger than the
           icon-button floor; this handle is the visual thumb drawn at the current point and is reached by
           keyboard through its own role="slider" contract. -->
      <div
        part="grid-handle"
        role="slider"
        tabindex=${this.effectiveDisabled ? '-1' : '0'}
        aria-label=${this.localize('colorPickerSaturationBrightness')}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow=${saturation}
        aria-valuetext=${this.localize('colorPickerSaturationBrightnessValue', undefined, {
          saturation: this.formatNumber(saturation),
          brightness: this.formatNumber(brightness),
        })}
        aria-readonly=${this.readonly ? 'true' : 'false'}
        aria-disabled=${this.effectiveDisabled ? 'true' : 'false'}
        style=${styleMap({
          insetInlineStart: `${saturation}%`,
          insetBlockStart: `${100 - brightness}%`,
        })}
        @keydown=${this.onGridKeyDown}
        @keyup=${this.onControlKeyUp}
      ></div>
    </div>`;
  }

  private renderHueSlider(): TemplateResult {
    const hue = Math.round(this.color.h);
    return html`<div
      part="slider hue-slider"
      @pointerdown=${(event: PointerEvent) => this.beginDrag(event, 'hue', event.currentTarget as HTMLElement)}
    >
      <!-- hit-area-exempt: the pointer target is the full-width slider track; the handle is its
           visual thumb, keyboard-reachable through its own role="slider" contract. -->
      <div
        part="slider-handle hue-slider-handle"
        role="slider"
        tabindex=${this.effectiveDisabled ? '-1' : '0'}
        aria-label=${this.localize('colorPickerHue')}
        aria-valuemin="0"
        aria-valuemax="360"
        aria-valuenow=${hue}
        aria-valuetext=${this.localize('colorPickerHueValue', undefined, { hue: this.formatNumber(hue) })}
        aria-readonly=${this.readonly ? 'true' : 'false'}
        aria-disabled=${this.effectiveDisabled ? 'true' : 'false'}
        style=${styleMap({
          insetInlineStart: `${(hue / 360) * 100}%`,
          '--lr-color-picker-swatch-color': cssColor(this.color),
        })}
        @keydown=${this.onHueKeyDown}
        @keyup=${this.onControlKeyUp}
      ></div>
    </div>`;
  }

  private renderOpacitySlider(): TemplateResult {
    const percent = Math.round(this.color.a * 100);
    const opaque = cssColor(hsva(this.color.h, this.color.s, this.color.v, 1));
    const clear = cssColor(hsva(this.color.h, this.color.s, this.color.v, 0));
    const toEnd = this.effectiveDirection === 'rtl' ? 'left' : 'right';
    return html`<div
      part="slider opacity-slider"
      style=${styleMap({
        '--lr-color-picker-opacity-gradient': `linear-gradient(to ${toEnd}, ${clear}, ${opaque})`,
      })}
      @pointerdown=${(event: PointerEvent) => this.beginDrag(event, 'alpha', event.currentTarget as HTMLElement)}
    >
      <!-- hit-area-exempt: same track-versus-thumb split as the hue slider above. -->
      <div
        part="slider-handle opacity-slider-handle"
        role="slider"
        tabindex=${this.effectiveDisabled ? '-1' : '0'}
        aria-label=${this.localize('colorPickerOpacity')}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow=${percent}
        aria-valuetext=${this.localize('colorPickerOpacityValue', undefined, {
          opacity: this.formatNumber(percent),
        })}
        aria-readonly=${this.readonly ? 'true' : 'false'}
        aria-disabled=${this.effectiveDisabled ? 'true' : 'false'}
        style=${styleMap({
          insetInlineStart: `${percent}%`,
          '--lr-color-picker-swatch-color': cssColor(this.color),
        })}
        @keydown=${this.onAlphaKeyDown}
        @keyup=${this.onControlKeyUp}
      ></div>
    </div>`;
  }

  private onSwatchKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || this.readonly || shouldIgnoreNavigationKey(event)) return;
    const entries = this.normalizedSwatches();
    const originIndex = Number((event.target as HTMLElement).dataset['index']);
    if (!Number.isInteger(originIndex)) return;
    const target = swatchKeyTarget(
      event.key,
      originIndex,
      entries.length,
      (index) => entries[index]!.disabled === true,
      isRtl(this),
    );
    if (target < 0) return;
    event.preventDefault();
    const origin = event.target as HTMLElement;
    this.onSwatchClick(entries[target]!);
    // Focus follows the selection a radio group actually holds: a vetoed request keeps it on the
    // origin, a redirect follows the redirected entry, and a listener that moved focus keeps it.
    // One that disabled the picker or made it read-only disables every swatch, so none takes focus.
    if (isLiveDisabled(this) || this.readonly || this.shadowRoot?.activeElement !== origin) return;
    // A value written by a listener is parsed only at the next update; read it now, a cleared one
    // as the black `willUpdate()` gives it.
    const written = !this.valueNeedsParse ? null
      : this.value === '' ? hsva(0, 0, 0, 1) : parseColor(this.value, this.ownerDocument);
    const current = formatColor(written ?? this.color, 'hexa');
    const focusIndex = entries[target]!.hexa === current
      ? target
      : entries.findIndex((entry) => entry.hexa === current && !entry.disabled);
    if (focusIndex < 0 || focusIndex === originIndex) return;
    this.renderRoot.querySelectorAll<HTMLElement>('[part~="swatch"]')[focusIndex]?.focus();
  };

  private renderSwatches(entries: readonly ProjectedSwatch[]): TemplateResult {
    const current = formatColor(this.color, 'hexa');
    const selected = entries.findIndex((entry) => entry.hexa === current);
    const tabbable = selected >= 0 && !entries[selected]!.disabled
      ? selected
      : entries.findIndex((entry) => !entry.disabled);
    return html`<div
      part="swatches"
      role="radiogroup"
      aria-label=${this.localize('colorPickerSwatches')}
      @keydown=${this.onSwatchKeyDown}
      @click=${this.onSwatchesClick}
    >
      ${guard([
        entries,
        selected,
        tabbable,
        this.effectiveDisabled,
        this.readonly,
        this.effectiveLocale,
        this.strings,
        // The resolved message itself, so a catalog registered for the active locale relabels.
        this.localize('colorPickerSwatch', undefined, { color: '' }),
      ], () =>
        entries.map((entry, index) => {
          const name = entry.label ?? this.localize('colorPickerSwatch', undefined, { color: entry.color });
          return html`
          <!-- hit-area-exempt: palette swatches are 24px targets separated by at least 4px, so
               adjacent centres stay 28px apart -- WCAG 2.5.8's target-spacing exception. -->
          <button
            type="button"
            role="radio"
            part=${index === selected ? 'swatch swatch-selected' : 'swatch'}
            data-index=${index}
            aria-checked=${index === selected ? 'true' : 'false'}
            aria-label=${name}
            tabindex=${index === tabbable ? '0' : '-1'}
            ?disabled=${this.effectiveDisabled || this.readonly || entry.disabled === true}
            style=${styleMap(entry.parsed ? { '--lr-color-picker-swatch-color': entry.css } : {})}
          >${entry.icon == null ? nothing : renderInertPresentation(entry.icon, { part: 'swatch-icon' })}${
            index === selected ? html`<span part="swatch-check" aria-hidden="true">${checkIcon()}</span>` : nothing
          }</button>
        `;
        }))}
    </div>`;
  }

  private onSwatchesClick = (event: Event): void => {
    const swatch = event
      .composedPath()
      .find((node): node is Element => isElementNode(node) && node.matches('[part~="swatch"]'));
    const entry = swatch ? this.normalizedSwatches()[Number(swatch.getAttribute('data-index'))] : undefined;
    if (entry) this.onSwatchClick(entry);
  };

  private renderPanel(
    name: string,
    labelledBy: string,
    describedBy: string,
    invalid: boolean,
  ): TemplateResult {
    return html`<div
      id=${this.panelId}
      part="panel"
      role="dialog"
      aria-label=${name || nothing}
      aria-labelledby=${labelledBy || nothing}
      aria-describedby=${describedBy || nothing}
      ?hidden=${!this.inline && !this.open}
    >${this.inline || this.open ? this.renderPanelBody(invalid) : nothing}</div>`;
  }

  private renderPanelBody(invalid: boolean): TemplateResult {
    const entries = this.normalizedSwatches();
    const fieldValue = this.pendingInput ?? this.getFormattedValue(this.activeFormat());
    const rejected = this.inputRejected && this.pendingInput !== undefined;
    return html`
      <span class="glass-scroll-layer" aria-hidden="true"></span>
      ${this.renderGrid()}
      <div class="row">
        <div
          part="preview"
          aria-hidden="true"
          style=${styleMap({ '--lr-color-picker-swatch-color': cssColor(this.color) })}
        ></div>
        <div class="sliders">${this.renderHueSlider()}${this.opacity ? this.renderOpacitySlider() : nothing}</div>
      </div>
      <div class="row">
        <input
          part="input"
          type="text"
          spellcheck="false"
          autocapitalize="off"
          autocorrect="off"
          autocomplete="off"
          .value=${live(fieldValue)}
          aria-label=${this.localize('colorPickerValueField')}
          aria-required=${this.required ? 'true' : 'false'}
          aria-invalid=${invalid || rejected ? 'true' : 'false'}
          ?data-rejected=${rejected}
          ?disabled=${this.effectiveDisabled}
          ?readonly=${this.readonly}
          @input=${this.onFieldInput}
          @change=${this.onFieldChange}
          @keydown=${this.onFieldKeyDown}
        />
        ${this.withoutFormatToggle || this.noFormatToggle
          ? nothing
          : html`<button
              type="button"
              part="format-button format-button__base format-button__button"
              aria-description=${this.localize('colorPickerToggleFormat')}
              ?disabled=${this.effectiveDisabled || this.readonly}
              @click=${this.onFormatClick}
            ><span part="format-button__start format-button__prefix"></span
              ><span part="format-button__label">${this.activeFormat().toUpperCase()}</span
              ><span part="format-button__end format-button__suffix"></span
              ><span part="format-button__caret"></span></button>`}
        ${this.hasEyeDropper
          ? html`<button
              type="button"
              part="eyedropper-button eye-dropper-button eyedropper-button__base eye-dropper-button__base eyedropper-button__button"
              aria-label=${this.localize('colorPickerEyeDropper')}
              ?disabled=${this.effectiveDisabled || this.readonly}
              @click=${this.onEyeDropperClick}
            ><span part="eyedropper-button__start eye-dropper-button__prefix">${eyeIcon()}</span
              ><span class="sr-only" part="eyedropper-button__label eye-dropper-button__label"
                >${this.localize('colorPickerEyeDropper')}</span
              ><span part="eyedropper-button__end eye-dropper-button__suffix"></span
              ><span part="eyedropper-button__caret eye-dropper-button__caret"></span></button>`
          : nothing}
      </div>
      ${entries.length > 0 ? this.renderSwatches(entries) : nothing}
    `;
  }

  override render(): TemplateResult {
    const hasLabel = this.withLabel || this.slotPresence.has('label') || Boolean(this.label);
    const supporting = formControlSupportingState({
      presence: this.slotPresence,
      idPrefix: 'color-picker',
      hint: this.hint,
      errorText: this.errorText,
      withHint: this.withHint,
      helpTextSlot: false,
    });
    const { hasHint, hasError } = supporting;
    const explicitLabel = hostAriaLabel(this);
    const name = explicitLabel ?? (!hasLabel ? this.localize('colorPicker') : '');
    const labelledBy = !explicitLabel && hasLabel ? this.labelId : '';
    const userInvalid = hasCustomState(this.internals, 'user-invalid');
    const invalid = hasError || userInvalid;
    const describedBy = [supporting.describedBy, this.valueTextId].filter(Boolean).join(' ');
    const requiredTextId = `${this.triggerId}-required`;
    const triggerDescribedBy = this.localDescriptionIds = [
      this.required && !this.inline ? requiredTextId : '',
      describedBy,
    ].filter(Boolean).join(' ');
    return html`<div
      part="form-control base color-picker"
      @focus=${this.controlFocusListener}
      @blur=${this.controlBlurListener}
    >
      <label id=${this.labelId} part="label form-control-label" for=${this.inline ? nothing : this.triggerId} ?hidden=${!hasLabel}
        >${this.slotPresence.has('label') ? nothing : this.label}<slot name="label"></slot
      ></label>
      ${this.inline ? nothing : html`<div part="trigger-container form-control-input">
        <button
          id=${this.triggerId}
          type="button"
          part="trigger"
          aria-label=${name || nothing}
          aria-labelledby=${labelledBy || nothing}
          aria-haspopup="dialog"
          aria-expanded=${this.open ? 'true' : 'false'}
          aria-controls=${this.panelId}
          aria-describedby=${triggerDescribedBy}
          aria-invalid=${invalid ? 'true' : 'false'}
          ?disabled=${this.effectiveDisabled}
          style=${styleMap({ '--lr-color-picker-swatch-color': cssColor(this.color) })}
          @click=${this.onTriggerClick}
        ></button>
      </div>`}
      ${this.required && !this.inline
        ? html`<span id=${requiredTextId} class="sr-only">${this.localize('fieldRequired')}</span>`
        : nothing}
      <span id=${this.valueTextId} class="sr-only"
        >${this.localize('colorPickerCurrentValue', undefined, {
          color: this.value || this.getFormattedValue(this.activeFormat()),
        })}</span
      >
      ${this.renderPanel(name, labelledBy, describedBy, invalid)}
      ${renderFormControlHintError({ idPrefix: 'color-picker', hint: this.hint, errorText: this.errorText, hasHint, hasError })}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-color-picker': LyraColorPicker;
  }
}
