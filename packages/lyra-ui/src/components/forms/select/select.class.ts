export type {} from '../combobox/option.class.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { positionIndex } from '../../../internal/keyed-index.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { foldSearchText } from '../../../internal/search-haystack.js';
import { authoredDefaultOptions, capOptionRows } from '../../../internal/option-selection.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { VetoWriteGuard, markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { FormControlController, reflectFormName } from '../../../internal/form-control-controller.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { acquireNativeControlDescription, type NativeControlDescriptionLease } from '../../../internal/native-control-description.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property, query, state } from 'lit/decorators.js';
import type { Placement } from '@floating-ui/dom';
import {
  LyraElement,
  type LyraEventDetailSnapshot,
} from '../../../internal/lyra-element.js';
import { layoutAxisExtent } from '../../../internal/layout-scale.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import {
  deferredPlaceReady as place,
  waitForDeferredPlacement,
  syncTopLayerRelease,
  topLayerPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import type { PlaceStrategy, PlaceSync } from '../../../internal/positioner.js';
import { PositioningStrategyState, positioningStrategyConverter, resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import type {
  LyraPickerDetailValue,
  LyraPickerValue,
} from '../../../internal/picker-value.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { hostAriaLabel, nextId, srOnly } from '../../../internal/a11y.js';
import {
  activateNonmodalOverlay,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { chevronIcon, closeIcon } from '../../../internal/icons.js';
import {
  VALIDITY_ANCHOR,
} from '../../../internal/anchored-validity.js';
import { setCustomState, syncValidityStates } from '../../../internal/custom-states.js';
import {
  OccurrenceQueue,
  OptionAdornmentCache,
  OptionCatalogMemo,
  SelectedWriteQueue,
  resolveMultipleSelectedWrites,
  resolveOccurrences,
  resolveSingleSelectedWrite,
} from '../../../internal/option-catalog-host.js';
import { PopupController, emitPopupEvent, outsidePressHandler } from '../../../internal/popup-controller.js';
import { revealRow } from '../../../internal/reveal-row.js';
import { TypeAheadBuffer, type TypeAheadMemo } from '../../../internal/type-ahead-buffer.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { isCatalogOptionAvailable, resolveListMove, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { finiteCount } from '../../../internal/numbers.js';
import { getListFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { styles } from './select.styles.js';
import { sizes } from '../../../internal/sizes.styles.js';
import type { LyraAppearance, LyraSize, LyraLabelDisplay, LyraLabelPlacement } from '../../../internal/variants.js';
import type { LyraOption } from '../combobox/option.class.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import {
  dispatchNativeEvent,
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import {
  literalSetConverter,
  optionalLiteralSetConverter,
  omittedEmptyStringConverter,
  blankNumberConverter,
} from '../../../internal/converters.js';
import { LYRA_SIZE_VALUES } from '../../../internal/variant-values.js';
import {
  getFormOwner,
  isBarredFromValidation,
  isLiveDisabled,
  setFormOwner,
  type FormOwnerValue,
} from '../../../internal/form-associated.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  isOptionSelectedDirty,
  isOptionSelectedWrite,
  wasOptionInitiallySelected,
  RESET_OPTION_SELECTED_FROM_OWNER,
  SET_OPTION_SELECTED_FROM_OWNER,
  isOptionElement as isLyraOptionElement,
  normalizeSelectionValues,
} from '../../../internal/option-selection.js';
import { tag } from '../../../internal/prefix.js';
import {
  currentValidityValidator,
  type LyraFormValidator,
} from '../form-validator.js';
import { bdi } from '../../../internal/bidi.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_selectSelectedOverflow, LYRA_DEFAULT_selectValueMissing } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_loading, LYRA_DEFAULT_notInCatalog, LYRA_DEFAULT_removeWithContext, LYRA_DEFAULT_select } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

installFormControlLabelSupport();


/** Re-exported so a consumer importing only the select subpath can still name the shared
 *  positioning vocabulary `positioningStrategy` uses. */
export type { LyraPickerDetailValue, LyraPickerValue, PlaceStrategy };


/** Renders one selected option's chip in `multiple` mode. Whatever it returns replaces the
 *  built-in `[part='tag']` chip for that option, so a caller that wants the default styling
 *  hooks re-declares `part="tag"` on its own root node. A returned string renders as **text**,
 *  never as markup. */
export type LyraSelectTagRenderer = (
  option: LyraOption,
  index: number
) => unknown;

/** `customTag()`'s "use the built-in chip" answer, distinct from any value a renderer can return. */
const NO_CUSTOM_TAG = Symbol('no-custom-tag');

// Closed sets: an unsupported attribute or property write resolves to the declared default (or, for
// the opt-in `sync`, to unset), so neither the reflected attribute nor positioning ever sees it.
const SELECT_SIZE = literalSetConverter<LyraSize>(LYRA_SIZE_VALUES, 'm');
const SELECT_APPEARANCE = literalSetConverter<LyraAppearance>(
  ['accent', 'filled', 'outlined', 'filled-outlined', 'plain'], 'outlined');
const SELECT_LABEL_DISPLAY = literalSetConverter<LyraLabelDisplay>(['visible', 'hidden'], 'visible');
const SELECT_LABEL_PLACEMENT = literalSetConverter<LyraLabelPlacement>(['top', 'start'], 'top');
const SELECT_PLACEMENT = literalSetConverter<Placement>([
  'top', 'top-start', 'top-end', 'right', 'right-start', 'right-end',
  'bottom', 'bottom-start', 'bottom-end', 'left', 'left-start', 'left-end',
], 'bottom');
const SELECT_SYNC = optionalLiteralSetConverter<PlaceSync>(['width', 'height', 'both']);

export interface LyraSelectEventMap<Multiple extends boolean = boolean> {
  'lr-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
  'lr-invalid': CustomEvent<null>;
  'lr-clear': CustomEvent<null>;
  input: InputEvent;
  change: Event;
  /** `detail.data` is index-aligned with `detail.value`: `data[i]` is the opaque `data` payload
   *  behind `value[i]`, by reference and never deep-cloned, or `undefined` for a value resolving
   *  to no live option -- see `isUnknownValue()`. */
  'lr-input': CustomEvent<
    LyraEventDetailSnapshot<{
      readonly value: LyraPickerDetailValue<Multiple>;
      readonly previousValue: LyraPickerDetailValue<Multiple>;
      readonly data: readonly unknown[];
    }>
  >;
  /** `detail.data` is index-aligned with `detail.value`: `data[i]` is the opaque `data` payload
   *  behind `value[i]`, by reference and never deep-cloned, or `undefined` for a value resolving
   *  to no live option -- see `isUnknownValue()`. */
  'lr-change': CustomEvent<
    LyraEventDetailSnapshot<{
      readonly value: LyraPickerDetailValue<Multiple>;
      readonly previousValue: LyraPickerDetailValue<Multiple>;
      readonly data: readonly unknown[];
    }>
  >;
  /** Cancelable proposal before a user selection change; opaque data items retain identity. */
  'lr-change-request': CustomEvent<
    LyraEventDetailSnapshot<{
      readonly value: LyraPickerDetailValue<Multiple>;
      readonly previousValue: LyraPickerDetailValue<Multiple>;
      readonly data: readonly unknown[];
    }>
  >;
  'lr-activate': CustomEvent<{ value: string }>;
  blur: FocusEvent;
  focus: FocusEvent;
}
/**
 * Stable per-event aliases, so a host can name one event's type without restating the detail
 * schema (or re-deriving it from `LyraSelectEventMap`). Each narrows with the same `Multiple`
 * parameter the component does: `LyraSelectChangeEvent<false>`'s `detail.value` is a `string`.
 */
export type LyraSelectChangeEvent<Multiple extends boolean = boolean> =
  LyraSelectEventMap<Multiple>['lr-change'];
export type LyraSelectInputEvent<Multiple extends boolean = boolean> =
  LyraSelectEventMap<Multiple>['lr-input'];

/**
 * `<lr-select>` — a plain closed-list dropdown: a direct `<lr-*>`
 * counterpart to `<wa-select>`/`<wa-option>`. Trigger is a button (not a text
 * input) -- click/Enter/Space/ArrowDown opens it, there's no typing-to-filter.
 * A printable keypress instead jumps (or, while closed, directly selects) the
 * next option whose label starts with what's been typed, like a native
 * `<select>`'s type-ahead. Closed multiple mode skips selected option occurrences and keeps
 * searching for a later unselected match, including another occurrence of the same value.
 *
 * Options are `<lr-option value>` children, the same element `<lr-combobox>`
 * uses. Unlike `lr-combobox` there is no filter/source/empty-text surface -- see
 * `<lr-combobox>` for the filterable case. `max-render` caps the mounted popup rows the same way.
 *
 * Deliberately no `readonly`: the native `<select>` has no read-only state either, so this control
 * offers `disabled` alone (which also leaves form submission). A read-only form view renders the
 * committed value as text, with a hidden input when it must still submit.
 *
 * `multiple` turns the committed `value` into a `string[]` and renders one removable chip per
 * selection. The chip row is a sibling overlaid on the real trigger button, never nested inside it,
 * so every remove control is valid independently-focusable interactive content. The trigger keeps
 * one complete visually-hidden joined-value node for assistive technology while the painted
 * built-in chip labels are hidden from it, preventing both truncation and duplicate announcement.
 * Picking a selected row again still toggles it off, Backspace/Delete on the trigger removes the
 * last selection, and `with-clear` removes all of them. `getTag` replaces a built-in chip entirely;
 * `max-options-visible` caps how many render before the rest collapse behind a localized "+N" chip.
 *
 * `with-clear`'s button renders inside the trigger's inline-end padding,
 * outboard of the expand icon, as a sibling of the trigger rather than a child
 * of it -- for the same nesting reason.
 * The trigger and overlaid multi-select tag row accept constrained allocation: long selected
 * labels ellipsize and long chips wrap within a 320px LTR or RTL container instead of widening it.
 *
 * Reuses `lr-combobox`'s popup positioning (`internal/positioner.js`) and
 * click-outside/Escape/Home/End/Arrow-key listbox navigation patterns,
 * adapted to a trigger button that keeps DOM focus throughout (the listbox's
 * "active" row is conveyed via `aria-activedescendant`, never actual focus),
 * matching the WAI-ARIA "select-only combobox" pattern.
 *
 * When `autoCommitSingleOption` is set and exactly one option is available
 * (excluding disabled, hidden, inert and `aria-disabled="true"` options), the popup never
 * opens at all: a click, Enter, Space, ArrowDown, or ArrowUp on the trigger
 * commits that sole option directly, and the trigger renders as a plain
 * `role="button"` with no chevron/`aria-haspopup`/`aria-expanded` rather than
 * a combobox with a permanently inert popup state — opening a one-row list to
 * pick the only available choice is pure friction with no real decision
 * behind it. This never changes `value`/validity defaults on its own — an
 * unselected single-option select stays unselected (and a `required` one
 * stays invalid) exactly like the multi-option case, until the trigger is
 * actually activated. `autoCommitSingleOption` defaults to `false`: by
 * default a select always renders the normal combobox/listbox/chevron
 * trigger no matter how many options are enabled, matching pre-1.3.0
 * behavior — opt in explicitly if a narrowing-to-one option list should
 * auto-commit.
 *
 * Deliberately does **not** perform implicit form submission on Enter (unlike `<lr-input>`/
 * `<lr-combobox>`/`<lr-date-input>`, which route through `internal/submit-on-enter.ts`): the
 * trigger is a `role="combobox"` button where Enter opens the listbox and, once open, commits the
 * active option — the ARIA combobox behavior its upstream counterpart follows. Submitting there
 * would shadow the only keyboard way to open the list.
 *
 * While the listbox is open, live option collection changes preserve the keyboard-active option
 * by element identity across reorders. If that option is removed or becomes unavailable, the
 * nearest available survivor takes over (preferring the following row on a tie); an empty
 * available collection clears `aria-activedescendant` instead of retaining an invalid index.
 *
 * Host `aria-describedby` targets (or, where the browser reflects ARIA element references, host
 * `ariaDescribedByElements`) supplement internal hint/error guidance on the semantic control,
 * including live target replacement and document adoption. Removing label, hint, or
 * error attributes safely omits their content while retaining native null property readback.
 * Mounted option `selected` writes immediately update the live value and submission silently;
 * reset defaults stay independent, and later default changes preserve a dirty selection.
 *
 * Assigning `undefined`/`null` to `value`/`defaultValue` clears the selection; every string,
 * including `''`, is instead a candidate value resolved against the current options -- an
 * `<lr-option value="">` is a legitimate row and now round-trips like any other. A committed value
 * matching no current option (a stale value, or a programmatic assignment with a typo) still
 * commits rather than being dropped, but renders with a dashed/italic `[part='unknown-value']`
 * badge instead of silently passing the raw string off as an ordinary label -- see
 * `isUnknownValue()`. Set `loading` while that same value's catalog simply hasn't arrived yet (an
 * async fetch still in flight, say): a still-unmatched value then renders the localized `loading`
 * placeholder instead, with no `unknown-value` badge, since it is not yet known to be missing. The
 * same flag covers an empty selection too -- with nothing selected the trigger shows that same
 * localized text in place of `placeholder`, so both halves of a pending state read the same words
 * without a consumer re-localizing them.
 * When not loading, before the browser has observed the default option slot, including during
 * server rendering, a committed value retains its raw code without an unavailable badge or custom unknown label.
 * Once the slot is observed, real option labels and genuinely unmatched feedback resolve normally.
 *
 * A slotted `<lr-option>`'s `start`/`end` (and the Shoelace `prefix`/`suffix` aliases) adornments
 * are cloned into the corresponding `[part='option-start']`/`[part='option-end']` listbox row,
 * mirroring `<lr-combobox>`.
 *
 * @customElement lr-select
 * @slot - `<lr-option>` elements.
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot help-text - Shoelace alias for `hint`.
 * @slot error - Custom error content.
 * @slot start - Decorative adornment at the inline-start of the trigger row, before the
 *   selected-value label. Its wrapper is always `aria-hidden` and inert because it lives inside
 *   the native trigger button; interactive content supplied here remains deliberately unavailable.
 * @slot end - Decorative adornment after the selected-value label and before the expand icon.
 *   Its wrapper has the same enforced inert/`aria-hidden` contract as `start`.
 * @slot prefix - Shoelace alias for `start`.
 * @slot suffix - Shoelace alias for `end`.
 * @slot clear-icon - Replaces the built-in clear glyph.
 * @slot expand-icon - Replaces the built-in expand glyph.
 * @event lr-change-request - Cancelable before a user selection change, including clearing or
 *   removing a tag. `detail: { value, previousValue, data }` describes the proposed selection;
 *   arrays are frozen and opaque data items retain identity. `preventDefault()` keeps the current
 *   value, selected options, and popup state; no value, activation, or clear notifications follow.
 *   Synchronous selection writes by a listener supersede the proposal, including same-value writes.
 *   Programmatic writes, reset/restoration, and re-picking the current option emit no request.
 * @event {Event} change - Fired when the selection changed, mirroring native
 *   `<select>`'s own event name. Read the new selection from `value`.
 * @event {InputEvent} input - Fired alongside `change` on every
 *   selection change (native `<select>` doesn't meaningfully distinguish the two either).
 * @event lr-input - Prefixed compatibility alias for `input`; `detail: { value, previousValue, data }`, where
 *   `data` is the opaque `data` payload of each newly committed occurrence (see `selectedData`),
 *   by reference, never deep-cloned.
 * @event {CustomEvent<LyraEventDetailSnapshot<{ readonly value: LyraPickerDetailValue<Multiple>; readonly previousValue: LyraPickerDetailValue<Multiple>; readonly data: readonly unknown[]; }>>} lr-change - Prefixed compatibility alias
 *   fired after `input` and `change` on the same selection change, mirroring `<lr-checkbox>`'s
 *   `lr-change`. Not fired for a programmatic `value` assignment. `detail.data` mirrors `lr-input`.
 * @event lr-activate - Fired on every accepted activation of an available listbox row -- a click, or
 *   Enter/Space on the active row -- whether or not the selection actually moved.
 *   `detail: { value }` carries the activated option's own value, always a single string even in
 *   `multiple` mode. Bubbling and composed, so a host outside the shadow tree receives it.
 *   Not cancelable: it is a notification that the user picked a row, not a veto point, and nothing
 *   in this component branches on it. In single-select mode, re-picking the already-selected row is
 *   the case `change`/`lr-change` deliberately stay silent for (matching a native `<select>`) --
 *   "re-run that filter" is a real intent -- and it is otherwise unobservable, because the rows
 *   live in this shadow root, so a retargeted `click` names no option and a keyboard commit
 *   produces no click at all. When an activation does move the selection,
 *   `input`/`lr-input`/`change`/`lr-change` are emitted first. Not fired for a programmatic
 *   `value` assignment, nor by the `with-clear` button.
 * @event lr-clear - The `with-clear` button emptied the selection, fired after the
 *   `input`/`lr-input`/`change`/`lr-change` sequence. Never fired when there was nothing to clear.
 * @event lr-show - The listbox is about to open, however `open` became true. Cancelable —
 *   `preventDefault()` leaves it closed and the reflected attribute untouched.
 * @event lr-hide - The listbox is about to close, however `open` became false. Conditionally
 *   cancelable: connected transitions can be vetoed on the same terms as `lr-show`; an
 *   already-removed element closing on disconnect cannot honour a veto. Disabling the control,
 *   directly or through a fieldset, force-closes it without this vetoable lifecycle because a
 *   disabled control cannot retain an interactive popup. A listbox that cannot be positioned
 *   closes with a non-cancelable `lr-hide` followed by `lr-after-hide`.
 * @event lr-after-show - The listbox finished opening and its transition settled.
 * @event lr-after-hide - The listbox finished closing and its transition settled.
 * @event lr-invalid - The select failed a validity check. Cancelable: calling
 * `preventDefault()` also cancels the native `invalid` event behind it, suppressing the
 * browser's own validation bubble so an app can present the failure its own way.
 * @event blur - Re-dispatched from the trigger as a bubbling, composed event.
 * @event focus - Re-dispatched from the trigger as a bubbling, composed event.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set. Style with `lr-select:state(required)`.
 * @cssstate optional - Matches while `required` is not set — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, including any
 * `setCustomValidity()` error.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything.
 * @cssstate user-valid - `valid`, but only after the user has interacted: picking an option, a
 * blur, `reportValidity()`, or a submission attempt. Not after a silent `checkValidity()` alone.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`: a pristine required select is genuinely invalid, but colouring it red
 * before the user has done anything is hostile.
 * @cssstate blank - Matches while no option is selected.
 * @csspart form-control - The outer wrapper around label, trigger, listbox, error and hint.
 * @cssprop [--lr-select-listbox-padding=var(--lr-space-xs)] - Inset space of the listbox.
 * @cssprop --lr-select-option-padding - Option padding, defaulting to the control's size treatment.
 * @cssprop --lr-select-option-min-block-size - Minimum option block size, defaulting to the control's size treatment.
 * @cssprop [--lr-select-option-radius=var(--lr-radius)] - Option corner radius.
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
 * @csspart form-control-label - The `<label>` element.
 * @csspart label - Wrapper around the visible label content.
 * @csspart form-control-input - Compatibility name for the control wrapper.
 * @csspart combobox - Compatibility name for the control wrapper.
 * Programmatic option `selected` writes reconcile parent selection once in the next microtask;
 * each option updates immediately and these writes emit no value-change events.
 *
 * @csspart option-overflow - Count of options omitted by the render cap.
 * @csspart trigger - The trigger button (positioning anchor).
 * @csspart display-input - The selected-value/placeholder display inside the trigger. In populated
 *   multiple mode it is visually hidden but exposes every selected label to assistive technology.
 * @csspart start - Inert, decorative wrapper around the `start` adornment slot; `hidden` while
 *   nothing is slotted.
 * @csspart end - Inert, decorative wrapper around the `end` adornment slot; `hidden` while nothing
 *   is slotted.
 * @csspart prefix - Shoelace compatibility part on the `prefix` slot.
 * @csspart suffix - Shoelace compatibility part on the `suffix` slot.
 * @csspart tags - The `multiple`-mode chip row, rendered as a sibling overlaid on the trigger.
 * @csspart tag - One selected-value chip. The "+N" overflow chip carries both `tag` and
 *   `tag-overflow`, so `::part(tag)` styles every chip and `::part(tag-overflow)` only that one --
 *   state after `::part()` never matches, so it is encoded in the part name instead.
 * @csspart tag-label - A chip's ellipsis-safe label.
 * @csspart tag__base - Compatibility name on a built-in selected-value chip.
 * @csspart tag__content - Compatibility name around a built-in chip's visible label.
 * @csspart tag__remove-button - A built-in chip's remove button.
 * @csspart tag__remove-button__base - Compatibility name on the same remove button.
 * @csspart tag__remove-button__button - Web Awesome-named alias on the same remove button.
 * @csspart tag-overflow - The "+N" chip standing in for the selections past `max-options-visible`.
 * @csspart clear-button - The `with-clear` button.
 * @csspart listbox - The managed nonmodal options popover; its stack depth comes from
 *   `--lr-overlay-stack-index` with `--lr-layer-dropdown` as the standalone fallback.
 * @csspart group-label - An option group's heading row, referenced by the enclosing `role="group"`.
 * @csspart option - An option row.
 * @csspart option-dot - An option row's leading status dot (when `dot-color` is set).
 * @csspart option-start - An option row's leading adornment, cloned from the source
 *   `<lr-option>`'s `start`/`prefix` slot. Inert and aria-hidden.
 * @csspart option-end - An option row's trailing adornment, cloned from the source
 *   `<lr-option>`'s `end`/`suffix` slot. Inert and aria-hidden.
 * @csspart option-label - An option row's label/sub wrapper.
 * @csspart option-sub - An option row's secondary line (when `sub` is set).
 * @csspart option-badge - The localized "not in catalog" badge on a synthetic unmatched-value row
 *   (`with-unknown-option` only).
 * @csspart unknown-value - Badge shown next to the trigger label or a `multiple`-mode tag when the
 *   committed value matches no current `<lr-option>` (see `isUnknownValue()`).
 * @csspart expand-icon - The dropdown indicator.
 * @csspart error - The error message.
 * @csspart hint - The hint message.
 * @csspart form-control-help-text - Shoelace compatibility name for the hint message.
 * @cssprop --lr-select-expand-size - Decorative expand-icon box size, scaled by `size`. The one
 *   piece of this component's geometry the shared ladder does not own: it sizes a glyph, not the
 *   control row.
 * @cssprop --lr-select-gap - Gap between the trigger's start adornment, label, end adornment, and
 *   expand icon. Doesn't vary by `size`.
 * @cssprop [--lr-select-radius=var(--lr-form-control-radius)] - Trigger corner radius, from the
 *   active `size` tier of the shared form-control ladder (the two tightest tiers take a smaller
 *   radius).
 * @cssprop --lr-select-trigger-padding - Trigger padding shorthand. Defaults to the active `size`
 *   tier's `var(--lr-form-control-padding-block) var(--lr-form-control-padding-inline)` from the
 *   shared ladder.
 * @cssprop [--lr-select-trigger-min-height=var(--lr-form-control-height)] - Trigger block-size
 *   floor, from the active `size` tier of the shared ladder, and live at every tier including the
 *   default `m` -- so a select is exactly as tall as an `<lr-button>`/`<lr-input>` of that tier.
 * @cssprop [--lr-select-font-size=var(--lr-form-control-font-size)] - Trigger font size, from the
 *   active `size` tier.
 * @cssprop --lr-select-tag-padding - Padding inside a `multiple`-mode chip. Defaults to the active
 *   `size` tier's chip padding, the same ladder `lr-combobox` uses for its tags.
 * @cssprop --lr-select-tag-font-size - Chip text size. Defaults to the active `size` tier's chip text
 *   size, as in `lr-combobox`.
 * @cssprop [--lr-select-tag-bg=var(--lr-color-brand-quiet)] - Chip background.
 * @cssprop [--lr-select-tag-color=var(--lr-color-text)] - Chip text color.
 * @cssprop [--lr-select-tag-radius=var(--lr-radius)] - Chip corner radius.
 * @cssprop [--lr-select-unknown-value-border-style=dashed] - Border style of an unknown-value chip
 *   (a `multiple`-mode `tag` whose committed value matches no current option) and of the synthetic
 *   `withUnknownOption` listbox row.
 * @cssprop [--lr-select-unknown-value-border-color=var(--lr-color-border)] - Border color of the
 *   same unknown-value chip and row.
 * @cssprop [--lr-select-option-badge-bg=var(--lr-color-brand-quiet)] - Background of the
 *   `[part='option-badge']` "not in catalog" badge.
 * @cssprop [--lr-select-tag-remove-hover-bg=color-mix(in srgb, currentColor 16%, transparent)] - Background of a
 *   hovered `[part='tag__remove-button']`. The pressed state mixes from this same token. Scoped
 *   independently of `--lr-select-trigger-hover-bg`/`--lr-select-option-active-bg`.
 * @cssprop [--tag-max-size=var(--lr-size-12rem)] - Maximum inline size of one selected-value tag.
 * @cssprop [--show-duration=var(--lr-transition-fast)] - Listbox enter-transition timing.
 * @cssprop [--hide-duration=var(--lr-transition-fast)] - Listbox exit-transition timing.
 * @cssprop [--lr-select-trigger-hover-bg=var(--lr-color-brand-quiet)] - Trigger background while
 * hovered. Accent appearance keeps its louder fallback, mixed from its own resting fill
 * (`--lr-select-trigger-fill`, else `--lr-color-brand`), when this hook is unset.
 * @cssprop [--lr-select-trigger-active-bg=color-mix(...)] - Trigger background while pressed.
 * @cssprop [--lr-select-open-border-color=var(--lr-color-brand)] - Trigger border while the
 * listbox is open.
 * @cssprop [--lr-select-option-active-bg=var(--lr-color-brand-quiet)] - Background of the
 *   hovered/keyboard-active option row. Not declared on `:host`, so a value set on any ancestor
 *   is never shadowed -- retheme just this row state without hijacking the shared
 *   `--lr-color-brand-quiet` token used by every other component's own hover/active state.
 * @cssprop [--lr-select-option-selected-bg=transparent] - Background of the currently-selected
 *   option row. Not declared on `:host`; retheme just the selected row without hijacking
 *   `--lr-color-brand`.
 * @cssprop [--lr-select-option-selected-border-color=var(--lr-color-brand)] - Border color of the
 *   selected option row.
 * @cssprop [--lr-select-option-selected-color=var(--lr-color-brand)] - Text color of the selected
 *   option row.
 * @cssprop [--lr-select-option-selected-font-weight=var(--lr-font-weight-semibold)] - Font weight
 *   of the selected option row.
 * @cssprop --lr-select-trigger-height - Exact trigger height. Unset by default, which leaves
 *   `--lr-select-trigger-min-height` as a floor only; set it to a length to both floor and cap the
 *   trigger (e.g. to pixel-match a sibling field in the same toolbar row). Because it is never
 *   declared by the component itself, it can be set from an ancestor or an outer-tree rule as well
 *   as inline on the element.
 * @cssprop [--lr-select-trigger-fill=var(--lr-color-surface)] - Resting trigger background. Read by
 * every appearance, each falling back to its own default (`--lr-color-surface-raised` for
 * `filled`/`filled-outlined`, `transparent` for `plain`, `--lr-color-brand` for `accent`), so one
 * value retints the trigger whichever treatment it is wearing.
 * @cssprop [--lr-select-trigger-border-color=var(--lr-color-border)] - Resting trigger border
 * color, `transparent` by default on the `filled`/`plain`/`accent` treatments.
 * @cssprop [--lr-select-trigger-hover-border-color=var(--lr-select-trigger-border-color)] - Trigger
 * border color while the pointer is over it. Unset, the border stays exactly where the resting
 * state left it.
 * @cssprop [--lr-form-control-focus-shadow=none] - The shared field focus halo, painted as a
 * `box-shadow` while this control is focused. One name for every field-shaped control in the
 * library, so a halo is configured once rather than per component. Additive: the focus outline and
 * border cue are the accessibility answer to focus and are never replaced by it.
 * @cssprop [--lr-form-control-transition=none] - Opt-in `transition` for this field's border and halo (for
 * example `border-color 150ms, box-shadow 150ms`). Unset, nothing animates; reduced motion always disables it.
 * @cssprop [--lr-form-control-focus-outline=var(--lr-focus-ring-width) solid var(--lr-focus-ring-color)] - Opt-in
 * replacement for the trigger's keyboard focus outline, an `outline` shorthand, for use with
 * `--lr-form-control-focus-shadow` or a border colour that still marks focus. Forced colours always
 * restores the standard ring.
 * @cssprop [--lr-select-open-shadow=var(--lr-form-control-focus-shadow)] - Halo painted while the listbox is open.
 * @cssprop [--lr-form-control-required-content=' *'] - The required marker appended to
 * `form-control-label` while `required` is set. Set it to `''` to suppress the marker, or to any
 * other quoted string (`' (required)'`, a localized word) to replace it.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required-marker color,
 * themeable independently of error text and invalid borders.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * required marker.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 * on the listbox. The listbox is a floating surface, so it retints with every other popup rather
 * than with the trigger it drops from.
 * @cssprop [--lr-overlay-border=var(--lr-color-border)] - Shared floating-surface edge colour, on
 * the listbox. Unlike a floating panel's decorative edge, it defaults to
 * the control tier: this popup belongs to the control it opens from.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, on the
 * listbox.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored listbox.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for
 *   {@link positioningStrategy}/`hoist`, read from computed style when the listbox is
 *   (re)positioned. Set it once on `:root`, a theme, or one clipping ancestor to change every
 *   unset select beneath it instead of authoring `positioning-strategy`/`hoist` on each instance;
 *   an explicit value on the instance always wins over it.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width honored by the
 *   scrolling `listbox`; set on `:root` or any ancestor to retune every internal scroll container.
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level scrollbar gutter honored by the
 *   scrolling `listbox`; see `--lr-theme-scrollbar-width`.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then
 *   track) honored by the scrolling `listbox`; see `--lr-theme-scrollbar-width`.
 * @status stable
 * @since 4.0.0
 */
export class LyraSelect<
  Multiple extends boolean = boolean,
> extends LyraFormControlElement<LyraSelectEventMap<Multiple>> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    loading: LYRA_DEFAULT_loading,
    notInCatalog: LYRA_DEFAULT_notInCatalog,
    removeWithContext: LYRA_DEFAULT_removeWithContext,
    select: LYRA_DEFAULT_select,
    selectSelectedOverflow: LYRA_DEFAULT_selectSelectedOverflow,
    selectValueMissing: LYRA_DEFAULT_selectValueMissing,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-input',
    'lr-change',
    'lr-change-request',
  ]);
  /** `data` carries opaque per-option caller payload -- preserve each item's identity through the
   *  frozen event envelope instead of recursively cloning unknown data, the same policy
   *  `<lr-prompt-queue>`'s `lr-queue-change` detail uses for its own `items`. */
  protected static override readonly identityEventDetailCollectionItems = Object.freeze({
    'lr-input': Object.freeze(['data']),
    'lr-change': Object.freeze(['data']),
    'lr-change-request': Object.freeze(['data']),
  });

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraSelect>[] {
    return [
      currentValidityValidator('required', 'disabled', 'value', 'multiple'),
    ];
  }
  static formAssociated = true;
  // `sizes` is the library's one form-control ladder, pulled in ahead of this component's own
  // sheet so every `--lr-select-*` geometry knob points at the active tier's value -- and so both
  // spellings of every tier (`s` and `small`, ...) work with no per-component rule.
  static override styles = [LyraElement.styles, sizes, styles, srOnly];

  static override properties = {
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
    multiple: { type: Boolean, reflect: true, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    required: { type: Boolean, reflect: true, noAccessor: true },
    value: { noAccessor: true },
    name: {
      reflect: true,
      noAccessor: true,
      converter: omittedEmptyStringConverter,
    },
    maxOptionsVisible: {
      converter: blankNumberConverter(3),
      attribute: 'max-options-visible',
      noAccessor: true,
    },
    defaultValue: { attribute: 'default-value', noAccessor: true },
  };

  /** Text shown on the trigger while nothing is selected. It still names the trigger when neither
   *  a host `aria-label` nor a `label` does. One exception to "an empty selection always shows
   *  this": while `loading` is `true` the trigger shows the localized `loading` text instead, so a
   *  consumer never has to re-localize that string in its own catalog to cover the empty half of a
   *  pending state -- see {@link loading}. The trigger's accessible name is unaffected either way.
   * @default '' */
  @property() placeholder = '';
  /** Visible label. A host `aria-label` wins on the internal trigger by attribute presence,
   * including an explicitly empty value; a whitespace-only one is ignored. */
  @property() label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   * @default 'visible'
   */
  @property({ attribute: 'label-display', reflect: true, converter: SELECT_LABEL_DISPLAY })
  get labelDisplay(): LyraLabelDisplay { return this._labelDisplay; }
  set labelDisplay(next: LyraLabelDisplay) {
    const normalized = SELECT_LABEL_DISPLAY.normalizeReflected(this, 'label-display', next);
    const old = this._labelDisplay;
    if (old === normalized) return;
    this._labelDisplay = normalized;
    this.requestUpdate('labelDisplay', old);
  }
  private _labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   * @default 'top'
   */
  @property({ attribute: 'label-placement', reflect: true, converter: SELECT_LABEL_PLACEMENT })
  get labelPlacement(): LyraLabelPlacement { return this._labelPlacement; }
  set labelPlacement(next: LyraLabelPlacement) {
    const normalized = SELECT_LABEL_PLACEMENT.normalizeReflected(this, 'label-placement', next);
    const old = this._labelPlacement;
    if (old === normalized) return;
    this._labelPlacement = normalized;
    this.requestUpdate('labelPlacement', old);
  }
  private _labelPlacement: LyraLabelPlacement = 'top';
  @property() hint = '';
  /** Shoelace alias for {@link hint}. `hint` wins when both are present. */
  @property({ attribute: 'help-text' }) helpText = '';
  /** SSR slot-presence hints for pre-hydration form chrome. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  @property({ attribute: 'error-text' }) errorText = '';
  /** Forwarded to the internal trigger button. */
  @property({ type: Boolean }) override autofocus = false;
  /** Forwarded to the internal trigger button. */
  @property() override title = '';
  private _open = false;
  /** Whether the listbox is open. Disabled controls synchronously normalize every opening write
   *  back to `false`, including reflected-attribute writes. */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const requested = Boolean(next);
    const normalized = requested && !isLiveDisabled(this);
    if (normalized === this._open) {
      // A reflected `open` attribute written while disabled must not remain as a CSS-only open
      // state after the property correctly rejected it.
      if (requested !== normalized && this.hasAttribute('open'))
        this.removeAttribute('open');
      return;
    }
    this.applyOpenState(normalized);
  }
  /** Visual size on the library's one control ladder — shared with `lr-button`/`lr-input`/
   *  `lr-combobox`/`lr-locale-picker`, so same-tier controls line up in a toolbar row. Accepts both
   *  the canonical `'2xs'`–`'xl'` steps and Web Awesome's/Shoelace's `'small'`/`'medium'`/`'large'`
   *  spellings of `s`/`m`/`l`; the two render identically. The listbox uses this tier for its
   *  option rows, including grouped rows. An unsupported value, and a removed attribute, resolve
   *  to `m`.
   * @default 'm' */
  @property({ reflect: true, converter: SELECT_SIZE })
  get size(): LyraSize { return this._size; }
  set size(next: LyraSize) {
    const normalized = SELECT_SIZE.normalizeReflected(this, 'size', next);
    const old = this._size;
    if (old === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', old);
  }
  private _size: LyraSize = 'm';
  /** Visual treatment of the trigger surface. An unsupported value, and a removed attribute,
   *  resolve to `outlined`.
   * @default 'outlined' */
  @property({ reflect: true, converter: SELECT_APPEARANCE })
  get appearance(): LyraAppearance { return this._appearance; }
  set appearance(next: LyraAppearance) {
    const normalized = SELECT_APPEARANCE.normalizeReflected(this, 'appearance', next);
    const old = this._appearance;
    if (old === normalized) return;
    this._appearance = normalized;
    this.requestUpdate('appearance', old);
  }
  private _appearance: LyraAppearance = 'outlined';
  /** Fully-rounded trigger corners. Changes the private radius default to `--lr-radius-pill`, so
   *  an inherited or direct `--lr-select-radius` remains authoritative. */
  @property({ type: Boolean, reflect: true }) pill = false;
  /** Preferred listbox placement. `flip`/`shift` may still override it to keep the popup in view,
   *  and the `left`/`right` component is swapped under RTL. Changes reposition an already-open
   *  listbox without closing it or changing overlay stack ownership. An unsupported value, and a
   *  removed attribute, resolve to `bottom`.
   * @default 'bottom' */
  @property({ reflect: true, converter: SELECT_PLACEMENT })
  get placement(): Placement { return this._placement; }
  set placement(next: Placement) {
    const normalized = SELECT_PLACEMENT.normalizeReflected(this, 'placement', next);
    const old = this._placement;
    if (old === normalized) return;
    this._placement = normalized;
    this.requestUpdate('placement', old);
  }
  private _placement: Placement = 'bottom';
  /**
   * Copies the trigger's width, height, or both onto the listbox -- the same property
   * `<lr-popup>`/`<lr-popover>`/`<lr-dropdown>`/`<lr-combobox>` spell, with the same values. Unset
   * (the default), the listbox sizes to its own content, clamped between `--lr-size-12rem` and
   * `--lr-size-28rem`. Set `sync="width"` so a full-width trigger with short
   * option labels gets a listbox that aligns to its own edges instead of floating narrower in the
   * middle -- the content clamp above no longer applies while this is set, since the trigger's own
   * width is now the intentional bound. A synced listbox is still bounded by the space actually
   * measured beside its anchor, so an over-wide trigger cannot push it off-screen. Changes
   * reposition an already-open listbox without closing it. An unsupported value, and a removed
   * attribute, leave it unset.
   * @default undefined
   */
  @property({ reflect: true, converter: SELECT_SYNC })
  get sync(): PlaceSync | undefined { return this._sync; }
  set sync(next: PlaceSync | undefined) {
    const normalized = SELECT_SYNC.normalizeReflected(this, 'sync', next);
    const old = this._sync;
    if (old === normalized) return;
    this._sync = normalized;
    this.requestUpdate('sync', old);
  }
  private _sync?: PlaceSync;
  private readonly strategy = new PositioningStrategyState(this, 'absolute');
  /**
   * CSS positioning scheme the listbox is laid out with -- the one property `<lr-select>`,
   * `<lr-dropdown>` and `<lr-popover>` all spell the same way. `absolute` (this control's mirrored
   * default) positions against the nearest containing block and scrolls with it; `fixed` positions
   * against the viewport and escapes most clipping ancestors, and escapes transformed, filtered or
   * contained ancestors by promoting the listbox into the browser top layer where the native
   * Popover API exists (otherwise, as before, such an ancestor contains and clips it). An
   * unsupported value resolves back
   * to the default. Changes apply live while open.
   * This property reports only the instance's own authored value (or the mirrored default); the
   * listbox is actually placed with the `--lr-positioning-strategy` cascading custom property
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
   * Shoelace's own spelling on `sl-select`), so it keeps working indefinitely; prefer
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
   * Shows the open listbox in the browser top layer wherever the native Popover API exists, so it
   * paints above every page layer whatever the stacking contexts around it. Use it inside a fixed
   * or sticky header, toolbar or rail with its own `z-index` that a sibling surface stacked higher
   * would otherwise cover: such an ancestor is only a stacking context, not a containing block, so
   * the automatic top-layer escape never applies, and no `z-index` on the listbox can lift it out
   * of that ancestor's context. While set, the listbox is placed with the `fixed` strategy
   * whatever `positioning-strategy` resolves to; no DOM node moves, so anchoring, RTL placement,
   * focus, Escape and the show/hide transition are unchanged. It stays promoted through its hide
   * transition and leaves the top layer once it settles closed. Stacking contexts are deliberately
   * not detected automatically. Without native Popover API support the listbox keeps its ordinary
   * `z-index` stacking. Same contract as `<lr-popover>`'s `top-layer`. Changes apply live while
   * open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Whether the last placement forced the top layer, so turning `topLayer` off demotes. */
  private placedTopLayer?: boolean;
  /** Shoelace boolean alias for the filled appearance. */
  @property({ type: Boolean, reflect: true }) filled = false;
  /** Show a button that empties the selection while there is anything selected. */
  @property({ type: Boolean, reflect: true, attribute: 'with-clear' })
  withClear = false;
  /** Shoelace's spelling of {@link withClear}, accepted so a mechanical `sl-` → `lr-` rename does
   *  not silently drop the clear button. Prefer `with-clear` in new code. */
  @property({ type: Boolean }) clearable = false;
  /** Renders a selected option's chip in `multiple` mode; see `LyraSelectTagRenderer`. */
  @property({ attribute: false }) getTag?: LyraSelectTagRenderer;
  /**
   * Appends every committed value that no `<lr-option>` claims to the end of the listbox as a
   * synthetic, re-selectable row badged with the localized `notInCatalog` text -- the policy
   * `<lr-model-select>` already ships.
   *
   * Off by default, because it adds a row to a listbox that has always rendered only real options.
   * Turn it on wherever a stored value can outlive its catalog entry: without it, the out-of-list
   * value is visible on the trigger but absent from the listbox, so a user who opens the listbox
   * has no way back to the value they arrived with. No synthetic row appears for a value `loading`
   * is currently suppressing -- see that property -- since it is not yet known to be unmatched.
   * @default false
   */
  @property({ type: Boolean, attribute: 'with-unknown-option', reflect: true })
  withUnknownOption = false;
  /**
   * Renders the label for a committed value that matches no option.
   *
   * `getTag` cannot serve this case: it is handed a matched option, which by definition does not
   * exist here, so the raw value string was the only thing left to render. This hook applies
   * everywhere that value's label appears -- the trigger, a `multiple` tag, and the synthetic
   * listbox row -- and is used only while the value is genuinely unmatched, so it can never
   * override a real option's own label. A blank return falls back to the raw value, exactly as no
   * hook at all would. Caller-supplied text: it is not localized here. Not consulted while
   * `loading` is `true` and the value is still unresolved -- see `loading` below -- because that
   * value is not yet known to be unmatched at all.
   */
  @property({ attribute: false }) getUnknownLabel?: (value: string) => string;
  /**
   * Whether a committed value's real label may still be pending -- e.g. the `<lr-option>` catalog
   * behind it is still being fetched/mounted asynchronously and simply hasn't arrived yet. While
   * `true`, a committed value that currently matches no option (the same condition `isUnknownValue()`
   * tests) renders the localized `loading` placeholder in the trigger label or the relevant
   * `multiple` tag instead of the raw value, and is not flagged with the dashed/italic
   * `notInCatalog`/`[part='unknown-value']` badge a genuinely unmatched value gets, nor added to the
   * synthetic `withUnknownOption` listbox row -- "not yet resolved" is a different state from "known
   * to be missing". With nothing selected at all -- a create form whose catalog is still being
   * fetched, or an edit form whose saved selection is legitimately empty -- the trigger shows that
   * same localized `loading` text in place of `placeholder`, so one property covers the whole
   * pending state rather than only its committed-value half and the two halves always read the
   * same words. The trigger's accessible name is unchanged by this: a host `aria-label` still
   * wins, then `label`, then `placeholder`, then the localized `select` fallback.
   * A value that already matches a live option is unaffected either way. Reflected
   * so `:host([loading])` is available as a styling hook. Never mutates `value`/`selectedOptions`
   * itself, and does not itself disable the trigger -- pair it with `disabled` when the control
   * should also be non-interactive while its catalog is pending.
   * @default false
   */
  @property({ type: Boolean, reflect: true }) loading = false;
  /**
   * Opt-in: when `true` and exactly one `<lr-option>` is enabled, the
   * trigger commits that option directly (click/Enter/Space/ArrowDown/
   * ArrowUp) instead of opening the listbox, and renders as a plain
   * `role="button"` with no chevron. Defaults to `false`, which always
   * renders the normal combobox/listbox/chevron trigger regardless of how
   * many options are enabled — the pre-1.3.0 behavior. See the class doc
   * above and `onlyOption` below for the full rationale.
   */
  @property({ type: Boolean, attribute: 'auto-commit-single-option' })
  autoCommitSingleOption = false;

  @state() private activeIndex = -1;
  /** Stable identity behind `activeIndex`, retained across collection reorder/removal and option
   *  availability changes so the numeric index never silently points at a different row. */
  private activeOption?: LyraOption;
  /** Maximum prefix of popup rows mounted before an overflow notice. Selected and active rows
   * are retained up to an absolute 1,000-row ceiling; excess selections remain committed.
   * Zero mounts only retained rows. Invalid values use 200. */
  // numeric-guard-exempt: capOptionRows() in internal/option-selection.ts bounds this value with finiteCount() before row selection.
  @property({ converter: blankNumberConverter(200), attribute: 'max-render' }) maxRender = 200;

  @state() private options: LyraOption[] = [];
  private callbackRefreshEpoch = 0;
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) this.callbackRefreshEpoch = (this.callbackRefreshEpoch ?? 0) + 1;
    super.requestUpdate(...args);
  }
  private readonly memo = new OptionCatalogMemo();
  private readonly adornments = new OptionAdornmentCache<LyraOption>();

  private get selectedLabels(): string {
    return this.memo.get('selectedLabels', [
      this._selected, this.options, this._selectedOptions, this.optionsObserved,
      this.getUnknownLabel, this.loading, this.effectiveLocale, this.strings, this.callbackRefreshEpoch,
    ], () => getListFormat(this.effectiveLocale, { type: 'unit' }).format(
      this.selectionEntries().map(({ value, index }) => this.labelFor(value, index))));
  }

  private get optionIndex() {
    return this.memo.get('index', [this.options], () => {
      const values = new Map<string, LyraOption>(); const positions = new Map<LyraOption, number>();
      this.options.forEach((option, index) => { positions.set(option, index); if (!values.has(option.value)) values.set(option.value, option); });
      return { values, positions, members: new Set(this.options) };
    });
  }
  /** The occurrence each committed value resolved to, index-aligned with `_selected` (`undefined`
   *  where none did) -- unlike the compacted `_selectedOptions`, an unknown value never shifts the
   *  occurrences after it onto the wrong chip. */
  private get selectedSlots(): ReadonlyArray<LyraOption | undefined> {
    return this.memo.get('selectedSlots', [this._selected, this._selectedOptions, this.options],
      () => this.resolveOccurrenceSlots(this._selected, this._selectedOptions));
  }
  private get selectedIndex() {
    return this.memo.get('selectedIndex', [this._selectedOptions, this.options], () => {
      const values = new Map<string, LyraOption>();
      for (const option of this._selectedOptions) if (!values.has(option.value)) values.set(option.value, option);
      return { values, members: new Set(this._selectedOptions) };
    });
  }
  /** An unobserved default slot is not an authoritative empty catalog. */
  @state() private optionsObserved = false;
  // Blur or interactive validation reveals errors; a pristine field stays visually neutral.
  @state() private touched = false;
  /** Whether the user has acted on this control yet, which is what gates the `user-valid`/
   *  `user-invalid` custom states. Deliberately separate from `touched` (which drives the visible
   *  `data-invalid`/`aria-invalid` pair): picking an option is an
   *  interaction the instant it happens, and so is interactive validation — `reportValidity()` and
   *  a submission attempt alike, via `installInteractionOnInvalid()` — exactly as it does for
   *  native `:user-invalid`. A silent `checkValidity()` alone never counts. Not `@state`: nothing
   *  in `render()` reads it. */
  private hasInteracted = false;
  // `[part]:empty` never matches because the literal `<slot>` child itself counts as content.
  // The shared controller seeds light DOM synchronously and delegates every named slot through one
  // listener, while the option collection below keeps its specialized identity-aware handler.
  private readonly slotPresence = new SlotPresenceController(this);
  @query('[part="trigger"]') private triggerElement?: HTMLButtonElement;
  // Initial options are collected from `firstUpdated()` as well; see the shared timing contract.
  @query('slot:not([name])') private optionsSlot?: HTMLSlotElement;

  private internals: ElementInternals;
  private validityController: FormControlController;
  /** Consumer-supplied validation message reflected through `custom-error`.
   * @default null */
  declare customError: string | null;
  // Tracked separately from the consumer's own `disabled` -- a native
  // `<input>`'s own `disabled` IDL property/attribute is never mutated by
  // fieldset cascading, so a consumer's explicit `disabled` must survive the
  // fieldset re-enabling (see `formDisabledCallback` below).
  private _fieldsetDisabled = false;
  private listId = nextId('select-list');
  private triggerId = nextId('select-trigger');
  private valueTextId = nextId('select-value');
  private cleanup?: DeferredOperationHandle;
  private overlayHandle?: OverlayHandle;
  private restoreFocusOnClose = true;
  private positionedDirection?: 'ltr' | 'rtl';
  private readonly popupController = new PopupController({
    host: this,
    popup: () => this.renderRoot.querySelector('[part="listbox"]'),
    emit: (name, cancelable) => emitPopupEvent(this, name, cancelable),
    onPointer: outsidePressHandler(this, {
      overlay: () => this.overlayHandle,
      dismiss: () => {
        this.restoreFocusOnClose = false;
        void this.hide();
      },
    }),
  });
  @state() private listboxHidden = true;
  /** Rows mount on first open, so a closed picker with hundreds of options stays cheap. */
  @state() private listboxRendered = false;
  @state() private listboxPositioned = false;

  private _isFirstUpdate = true;
  private openVetoed = false;
  private previousValue: string | string[] = '';
  // A disable-forced close has no vetoable lifecycle, but that suppression belongs only to the
  // exact `open` write that enforced the policy. A later enable + show in the same Lit batch is a
  // new transition and must still emit/settle normally.
  private openStateGeneration = 0;
  private pendingOpenTransitionStart?: boolean;
  private suppressedOpenLifecycleGeneration?: number;
  // The committed selection, always an array -- capped to one entry outside
  // `multiple` mode, where `value`'s getter unwraps it back to a plain string.
  private _selected: string[] = [];
  // Public values are not required to be unique. Keep the selected options'
  // element identity separately so two same-valued rows never both become
  // selected and a click on the later occurrence cannot route to the first.
  private _selectedOptions: LyraOption[] = [];
  // Preserve the value an occurrence owned at commit time. An option's value may change before
  // its next synchronous selected write, while the committed value list still holds the old text.
  private _selectedValuesByOption = new Map<LyraOption, string>();
  private _multiple = false;
  private _disabled = false;
  private _required = false;
  // What `form.reset()` restores to. Captured exactly once, from whatever
  // `<lr-option selected>` markup was present the first time slotted
  // options are collected (mirrors native `<select><option selected>`) --
  // never from the `value` setter, so a user picking an option (even the
  // very first pick on an initially-unselected select) can't itself become
  // the reset default. See lr-combobox's identical `_defaultSelected`.
  private _defaultSelected: string[] = [];
  private _defaultSelectedOptions: LyraOption[] = [];
  private _defaultCaptured = false;
  private _valueDirty = false;
  // A restored value must win over declarative selected markup collected by
  // the first asynchronous slotchange. Cleared by the next ordinary value write.
  private _restoredStateActive = false;
  // `value`/`defaultValue` truncate to a single entry while `multiple` is
  // still (or defaults to) `false`. Before this element's first update, an enclosing template's
  // property bindings commit in source order -- e.g. `.value=${arr}` before a later
  // `.multiple=${true}` -- so the setter can truncate against a `multiple` that hasn't landed yet
  // for this same update. Retaining the raw pre-truncation argument here and re-applying it once
  // more from `willUpdate()`, after `multiple` has settled for this update, re-derives the correct
  // multi-value selection without changing synchronous post-mount assignments. selectedOptions
  // instead retains a snapshot of contained occurrences until the initial slot catalog is known.
  private _pendingInitialValue?: string | string[] | null;
  private _pendingInitialSelectedOptions?: LyraOption[];
  private _pendingInitialDefaultValue?: string | string[] | null;
  // Suppresses re-stashing while willUpdate() re-invokes a setter above -- `hasUpdated` is still
  // `false` at that point (it only flips after this first update fully completes).
  private _resolvingPendingInitialSelection = false;
  // Set once the `defaultValue` *property* (as opposed to the `default-value` *attribute*, which
  // `hasAttribute('default-value')` already detects) has been explicitly written. Without this,
  // `collectOptions()`'s first pass and `refreshOptionDefaults()` -- both of which capture
  // `_defaultSelected` from declarative `<lr-option selected>`/`defaultSelected` markup whenever
  // `default-value` is absent -- run on every option connecting and silently discard an explicit
  // `.defaultValue = …` property write the instant the *next* option connects, since neither one
  // has any other way to know the default was already set programmatically.
  private _defaultValueDirty = false;
  // Accent-insensitive, matching the labels the buffer is compared against.
  private readonly typeBuffer = new TypeAheadBuffer(this, foldSearchText);
  private readonly typeAheadMemo: TypeAheadMemo = new WeakMap();
  /** Watches the trigger's start/end adornments while `multiple`, so the overlaid chip row is inset
   *  past them instead of painting over them. Idle (and unobserved) in single mode. */
  private readonly adornmentObserver = new OwnedResizeObserver(this, () => this.measureAdornmentInsets());

  /** Focus the internal select trigger. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.triggerElement?.focus(options);
  }

  /** Blur the internal select trigger. */
  override blur(): void {
    this.triggerElement?.blur();
  }

  /** Activates the internal trigger button -- `HTMLElement.prototype.click()` on a custom
   *  element with no native click semantics of its own is otherwise a no-op, so a generic
   *  form-submit helper or automation script calling `.click()` on the host would silently do
   *  nothing without this forwarding override. Mirrors `<lr-button>`'s identical `click()`. */
  override click(): void {
    if (!isLiveDisabled(this)) this.triggerElement?.click();
  }

  // Hand-written accessor (mirrors the `value` accessor below, and the
  // `FormAssociated.name` in `../../internal/form-associated.ts`): a
  // form-associated custom element's submitted entry name is resolved by the
  // browser from the live `name` *content attribute*, read synchronously at
  // FormData-construction/submit time (see `syncFormValue()` below) -- Lit's
  // async (microtask-deferred) `reflect: true` alone would leave a
  // property-only assignment like `el.name = 'b'` invisible to a same-tick
  // `new FormData(form)`/submit, so the attribute write happens here instead.
  private _name = '';
  // `noAccessor` hand-rolled accessor (mirrors `name`/`multiple` above): the cap feeds a
  // `slice()` on every render, so a NaN/negative value must never reach it -- sanitized
  // synchronously here via `finiteCount` rather than left for Lit's default async field setter
  // to hand through unchecked.
  private _maxOptionsVisible = 3;

  constructor() {
    super();
    this.validityController = new FormControlController(this, {
      invalid: (init) => this.emit('lr-invalid', null, init),
      interacted: this.markInteracted,
      customError: () => this.validityController.customValidityMessage,
    });
    this.internals = this.validityController.formInternals;
    new GlassScrollLayer(this, '[part="listbox"]', () => this.open);

    this.syncFormValue();
  }

  /** Browser-resolved form owner. Assigning a form id string or form element updates the `form`
   * content attribute while reads remain element-valued.
   * @attr form ID of an external form owner.
   * @default null */
  get form(): HTMLFormElement | null {
    return getFormOwner(this.internals);
  }
  set form(owner: FormOwnerValue) {
    setFormOwner(this, owner);
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.renderRoot?.querySelector('[part="trigger"]') ?? null;
  }

  private localDescriptionIds = '';
  private externalDescriptionLease?: NativeControlDescriptionLease;

  private syncExternalDescription(): void {
    if (!this.isConnected) return;
    const target = this.renderRoot.querySelector<HTMLElement>('[part="trigger"]');
    if (!target) return;
    if (this.externalDescriptionLease) this.externalDescriptionLease.update(target);
    else this.externalDescriptionLease = acquireNativeControlDescription(this, target, () => this.localDescriptionIds);
  }

  private releaseExternalDescription(): void {
    this.externalDescriptionLease?.release();
    this.externalDescriptionLease = undefined;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncExternalDescription();
    if (this.hasUpdated && this.multiple) this.adornmentObserver.resume();
    if (this.optionRefreshDeferred) {
      this.optionRefreshDeferred = false;
      this.flushOptionRefresh();
    }
    this.updateValidity();
    if (this.hasUpdated && this.open)
      queueMicrotask(() => this.reconnectOpenPopup());
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed); // no-op in LyraElement/ReactiveElement today, but a future mixin's
    // willUpdate() layered under this class must still run.
    // `hasUpdated` flips to `true` before `updated()` even sees its first
    // call, so it can't distinguish "just mounted" from "just changed" there
    // -- capture that distinction here, while it's still reliable, for
    // `updated()`'s `open`-handling below to consult.
    this._isFirstUpdate = !this.hasUpdated;
    // Re-apply initial values once `multiple` has settled. Occurrence-based selectedOptions
    // requests wait for the first collected slot catalog, after its reset defaults are captured.
    if (
      this._isFirstUpdate &&
      (this._pendingInitialDefaultValue !== undefined ||
        this._pendingInitialValue !== undefined)
    ) {
      this._resolvingPendingInitialSelection = true;
      try {
        if (this._pendingInitialDefaultValue !== undefined) {
          const pending = this._pendingInitialDefaultValue;
          this._pendingInitialDefaultValue = undefined;
          this.assignDefaultValue(pending);
        }
        if (this._pendingInitialValue !== undefined) {
          const pending = this._pendingInitialValue;
          this._pendingInitialValue = undefined;
          this.assignValue(pending);
        }
      } finally {
        this._resolvingPendingInitialSelection = false;
      }
    }
    this.announceOpenTransition(changed);
    if (changed.has('open') && !this.openVetoed) this.listboxPositioned = false;
    if (this.open) {
      this.listboxHidden = false;
      this.listboxRendered = true;
    }
    if (changed.has('open') && !this.openVetoed) {
      // An accepted open activates the committed option and a close clears it; a vetoed transition
      // keeps its active descendant for assistive technology and Enter.
      const navigable = this.navigableOptions();
      this.setActiveIndex(this.open ? navigable.findIndex((option) => this.selectedIndex.members.has(option)) : -1, navigable);
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed); // no-op in LyraElement/ReactiveElement today, but a future
    // mixin's firstUpdated() layered under this class must still run.
    // Collect options present at connect so the select does not render an empty list. Skip an
    // empty assignment so later options can receive normal first-pass default handling;
    // collectOptionsFromSlot() identity-diffs its result to avoid reseeding on duplicate delivery.
    // Defer because options and seeded selection are reactive; writing them in firstUpdated()
    // triggers Lit's post-update warning. This microtask runs before callers' updateComplete
    // continuations.
    const slot = this.optionsSlot;
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => {
        const assigned = s.assignedElements({ flatten: true });
        this.optionsObserved = true;
        if (assigned.some(isLyraOptionElement)) {
          this.collectOptionsFromSlot(s);
        }
      });
    });
  }

  private applyOpenState(next: boolean): void {
    const old = this._open;
    if (this.pendingOpenTransitionStart === undefined)
      this.pendingOpenTransitionStart = old;
    this.openStateGeneration++;
    this._open = next;
    this.requestUpdate('open', old);
  }

  /** Enforces a platform policy close without exposing an author veto point. A disabled form
   * control cannot keep an interactive popup open even when an ordinary `lr-hide` listener would
   * cancel a user-requested close. */
  private forceCloseOpenState(): void {
    this.listboxHidden = true;
    this.listboxRendered = false;
    // A normal close may already have changed `_open` in this task while its willUpdate veto point
    // is still pending. Suppress that exact transition as well, but do not leave a sticky flag on a
    // control that was already settled closed: it could be re-enabled and shown before this batch
    // renders.
    const isClosing = this._open || this.pendingOpenTransitionStart === true;
    this.popupController.cancel();
    if (!this._open) {
      if (isClosing)
        this.suppressedOpenLifecycleGeneration = this.openStateGeneration;
      if (this.hasAttribute('open')) this.removeAttribute('open');
      return;
    }
    this.applyOpenState(false);
    this.suppressedOpenLifecycleGeneration = this.openStateGeneration;
  }

  /**
   * Emits the cancelable `lr-show`/`lr-hide` veto point for this update's `open` transition.
   *
   * It lives here rather than in `updated()` because a veto has to be answered *before* anything
   * observable happens: `willUpdate()` still runs ahead of render and attribute reflection, so
   * restoring `open` here leaves the listbox, the reflected attribute and the property agreeing
   * with each other without a visible open-then-close flash. Keeping it on the `open` transition
   * (rather than inside `show()`/`hide()`) preserves the existing rule that the lifecycle fires
   * however `open` changed, including a direct `el.open = true` that bypasses both methods.
   */
  private announceOpenTransition(changed: PropertyValues): void {
    this.openVetoed = false;
    if (
      !changed.has('open') ||
      this._isFirstUpdate ||
      this.suppressedOpenLifecycleGeneration === this.openStateGeneration
    ) {
      return;
    }
    // Removal cannot be vetoed -- the element is already gone -- so the disconnect-driven close
    // is announced without offering a veto nobody could honour.
    if (!this.isConnected) {
      emitPopupEvent(this, 'lr-hide', false);
      return;
    }
    this.openVetoed = this.popupController.announce(this.open, () => {
      this.open = !this.open;
    });
  }

  /** Submission name.
   * @default '' */
  get name(): string {
    return this._name;
  }
  set name(next: string | null) {
    const old = this._name;
    this._name = next ?? '';
    reflectFormName(this, this._name);
    // A `multiple` select submits a FormData whose keys are baked in at write time, so the
    // submitted entry has to be rebuilt whenever the name changes -- synchronously, for the same
    // same-tick-submit reason the attribute is written here rather than reflected by Lit.
    this.syncFormValue();
    this.requestUpdate('name', old);
  }

  /** Whether several options can be selected at once. Flipping it re-shapes `value` (a string
   *  becomes a `string[]`) and the submitted form entry, so it is normally set once declaratively.
   *  @default false */
  get multiple(): boolean {
    return this._multiple;
  }
  set multiple(next: boolean) {
    markVetoGuardWrite(this.selectionWriteGuard);
    const old = this._multiple;
    this._multiple = Boolean(next);
    this.toggleAttribute('multiple', this._multiple);
    // Leaving `multiple` collapses the selection to its first entry, so the single-mode
    // string value and the submitted entry can never disagree with what the trigger shows.
    if (!this._multiple && this._selected.length > 1) {
      // Keep the first VISIBLE selection. Before the catalog is observed a committed `''` may still
      // be an option that has not mounted yet, so the raw first entry is kept then.
      const first = this.optionsObserved ? this.selectionEntries()[0] : undefined;
      const index = first?.index ?? 0;
      this.setSelection(
        this._selected.slice(index, index + 1),
        [this.selectedSlots[index]]
      );
    } else {
      this.syncFormValue();
    }
    this.requestUpdate('multiple', old);
  }

  /** Maximum number of selected-value chips shown before the rest collapse behind a localized
   *  "+N" chip (`multiple` only). `0` removes the cap. Sanitized to a finite, non-negative
   *  integer, falling back to `3`.
   *  @default 3 */
  get maxOptionsVisible(): number {
    return this._maxOptionsVisible;
  }
  set maxOptionsVisible(next: number) {
    const old = this._maxOptionsVisible;
    this._maxOptionsVisible = finiteCount(next, 3);
    this.requestUpdate('maxOptionsVisible', old);
  }

  /** Whether user interaction and form participation are disabled.
   * @default false */
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    markVetoGuardWrite(this.selectionWriteGuard);
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.toggleAttribute('disabled', this._disabled);
    this._fieldsetDisabled =
      this.validityController?.fieldsetDisabled(this._fieldsetDisabled) ?? this._fieldsetDisabled;
    if (this._disabled) this.forceCloseOpenState();
    // Disabling bars constraint validation, so the violation itself is recomputed here -- not just
    // the states republished.
    this.updateValidity();
    this.requestUpdate('disabled', old);
  }

  /** Whether at least one selected option is required for validity.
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

  /** Whether a committed `''` is a real selection: only while some option declares `value=""`.
   *  Otherwise it is the "nothing selected" placeholder and stays out of every public reading. */
  private emptyValueSelectable(): boolean {
    return this.resolvedLabelFor('', 0) !== undefined;
  }

  /** The visible committed values paired with their raw `_selected` slot. Every path that reads,
   *  indexes, removes or reports the selection goes through this one projection, so a hidden `''`
   *  entry can never shift a chip onto the wrong slot, misalign `selectedData`, or leak into an
   *  event detail. */
  private selectionEntries(
    values: readonly string[] = this._selected
  ): Array<{ value: string; index: number }> {
    const keepEmpty = !values.includes('') || this.emptyValueSelectable();
    const entries: Array<{ value: string; index: number }> = [];
    values.forEach((value, index) => {
      if (keepEmpty || value !== '') entries.push({ value, index });
    });
    return entries;
  }

  private get effectiveSelected(): readonly string[] {
    if (!this._selected.includes('') || this.emptyValueSelectable()) {
      return this._selected;
    }
    return this._selected.filter((value) => value !== '');
  }

  /** The selected value: a single string outside `multiple` mode (empty when nothing is
   *  selected), a `string[]` inside it.
   *
   *  Assigning `undefined` or `null` clears the selection -- the documented "unset" contract.
   *  Every string, including `''`, is instead a candidate value resolved against the current
   *  `<lr-option>`s: an option may legitimately declare `value=""`, and assigning `''` selects it
   *  when present (mirroring what clicking that row already did). A `''`/non-array assignment that
   *  matches no option still commits, exactly like any other unmatched string -- see
   *  `isUnknownValue()`.
   *
   *  `LyraPickerValue<Multiple>` narrows to `string` on a `LyraSelect<false>` and `string[]` on a
   *  `LyraSelect<true>`; the unnarrowed default resolves to the published union below, which is
   *  why the manifest type is pinned here rather than left to the inferred alias name.
   *  @type {string | string[]} */
  get value(): LyraPickerValue<Multiple> {
    const selected = this.effectiveSelected;
    return (
      this.multiple ? [...selected] : selected[0] ?? ''
    ) as LyraPickerValue<Multiple>;
  }
  set value(next: LyraPickerValue<Multiple> | null | undefined) {
    if (!this._resolvingPendingInitialSelection) {
      this._pendingInitialSelectedOptions = undefined;
      if (!this.hasUpdated) this._pendingInitialValue = next;
    }
    this._restoredStateActive = false;
    this._valueDirty = true;
    const values = normalizeSelectionValues(next);
    this.setSelection(values);
  }

  /** Reset value, matching the mapped native-like select contract. The `default-value` attribute
   * supplies the single-mode string form; property writes may use a string array in `multiple`
   * mode. Changing the default updates the live value only while it is still pristine.
   * `undefined`/`null` clear the default; `''` is a candidate value like any other -- see the
   * `value` setter's doc for the full contract.
   * @default ''
   * @type {string | string[]} */
  get defaultValue(): LyraPickerValue<Multiple> {
    return (
      this.multiple ? [...this._defaultSelected] : this._defaultSelected[0] ?? ''
    ) as LyraPickerValue<Multiple>;
  }
  set defaultValue(next: LyraPickerValue<Multiple> | null | undefined) {
    if (!this.hasUpdated && !this._resolvingPendingInitialSelection) this._pendingInitialDefaultValue = next;
    this._defaultValueDirty = true;
    const old = this.multiple
      ? [...this._defaultSelected]
      : this._defaultSelected[0] ?? '';
    const values = normalizeSelectionValues(next);
    this._defaultSelected = this.multiple ? [...values] : values.slice(0, 1);
    this._defaultSelectedOptions = this.resolveOccurrences(
      this._defaultSelected
    );
    if (!this._valueDirty && !this._restoredStateActive) {
      this.setSelection(
        [...this._defaultSelected],
        [...this._defaultSelectedOptions]
      );
    }
    this.requestUpdate('defaultValue', old);
  }

  /** Live selected option occurrences. Writes commit the referenced live options through the
   * same event-silent path as a `value` assignment; foreign/detached options are ignored and
   * single mode keeps only the first occurrence. Reads return a fresh snapshot, so mutating the
   * returned array never mutates the control's identity bookkeeping.
   * @default [] */
  get selectedOptions(): LyraOption[] {
    return [...this._selectedOptions];
  }
  set selectedOptions(next: LyraOption[]) {
    const candidates = isRuntimeArray(next) ? next : [];
    if (!this._resolvingPendingInitialSelection) {
      this._pendingInitialValue = undefined;
      this._pendingInitialSelectedOptions = !this.hasUpdated
        ? candidates.filter((option) => isLyraOptionElement(option) && this.contains(option))
        : undefined;
    }
    this._restoredStateActive = false;
    this._valueDirty = true;
    const catalog = candidates.length > 1 ? new Set(this.options) : undefined;
    const seen = new Set<LyraOption>();
    const live = candidates.filter((option): option is LyraOption => {
      if (seen.has(option)) return false;
      seen.add(option);
      return isLyraOptionElement(option) && this.contains(option) &&
        (catalog ? catalog.has(option) : this.options.includes(option));
    });
    const selected = this.multiple ? live : live.slice(0, 1);
    this.setSelection(
      selected.map((option) => option.value),
      selected
    );
  }

  /** The opaque `data` payload of each committed value, index-aligned with `value` -- always an
   * array the same length as `value`, in both single and `multiple` mode. A committed value with
   * no currently live matching option -- see `isUnknownValue()` -- fills its own slot with
   * `undefined` rather than shifting the entries after it, so `selectedData[i]` always describes
   * `(this.multiple ? this.value[i] : this.value)`. Reached by reference, never deep-cloned: the
   * light-DOM counterpart to an async combobox source row's own `data` field, surfaced through
   * `selectedRows`.
   * @default [] */
  get selectedData(): readonly unknown[] {
    const slots = this.resolveOccurrenceSlots(this._selected, this._selectedOptions);
    return this.selectionEntries().map(({ index }) => slots[index]?.data);
  }

  /**
   * The single write path for the committed selection. `preferred` carries the exact
   * `<lr-option>` occurrences a caller already resolved (a click routes to the row that was
   * actually pressed, not to the first row sharing its value); anything missing is resolved by
   * value against the current option list.
   */
  private setSelection(
    next: string[],
    preferred: Array<LyraOption | undefined> = []
  ): void {
    this.selectedWrites.clear();
    markVetoGuardWrite(this.selectionWriteGuard);
    // Multiple-selection identity is occurrence-based. Preserve duplicate strings so two distinct
    // same-valued options survive through value, tags, restoration and FormData.
    const values = this.multiple ? [...next] : next.slice(0, 1);
    const previousValues = this._selected;
    const previousOptions = this._selectedOptions;
    // Same projection as `value`, so a hidden `''` never reaches an event's `previousValue`.
    const old = this.multiple ? [...this.effectiveSelected] : previousValues[0] ?? '';
    this.previousValue = old;
    this._selected = values;
    this._selectedOptions = this.resolveOccurrences(values, preferred);
    this.syncFormValue();
    this.reflectSelected();
    this.updateValidity();
    this.requestUpdate('value', old);
    // A different occurrence can carry the same public value. Lit's normal
    // value change detection is intentionally silent for same-string writes,
    // so schedule the occurrence-only render explicitly.
    const sameValues =
      previousValues.length === values.length &&
      previousValues.every((value, i) => value === values[i]);
    const sameOptions =
      previousOptions.length === this._selectedOptions.length &&
      previousOptions.every((option, i) => option === this._selectedOptions[i]);
    if (sameValues && !sameOptions) this.requestUpdate();
  }

  /** Maps each selected value onto one live `<lr-option>`, honouring a caller-supplied
   *  occurrence when it is still slotted and never handing the same element to two values. */
  private resolveOccurrences(
    values: string[],
    preferred: Array<LyraOption | undefined> = []
  ): LyraOption[] {
    return this.resolveOccurrenceSlots(values, preferred).filter(
      (option): option is LyraOption => option !== undefined
    );
  }

  /** Same resolution as `resolveOccurrences()`, but keeps one slot per `values` entry --
   *  `undefined` where nothing resolves -- so a caller needing index alignment with `values`
   *  (e.g. `selectedData`) never has to guess which value a dropped occurrence belonged to. */
  private resolveOccurrenceSlots(
    values: string[],
    preferred: Array<LyraOption | undefined> = []
  ): Array<LyraOption | undefined> {
    if (values.length === 0) return [];
    // Single selection needs no catalog-sized allocation, especially for an early match.
    if (values.length === 1) {
      const value = values[0]!;
      const hint = preferred.length === 1
        ? preferred[0]
        : preferred.find((option) => option?.value === value);
      return [hint && hint.value === value && this.options.includes(hint)
        ? hint
        : this.options.find((option) => option.value === value)];
    }

    // Index only this resolution: option values and catalog membership remain live between calls.
    const requested = new Set(values);
    const catalog = new Set(this.options);
    const claimed = new Set<LyraOption>();
    const queue = (options: readonly (LyraOption | undefined)[]) =>
      new OccurrenceQueue(options, option => option.value, { accept: value => requested.has(value), claimed });
    const preferredQueue = preferred.length === values.length ? undefined : queue(preferred);
    let fallbackQueue: OccurrenceQueue<LyraOption> | undefined;
    return values.map((value, index) => {
      // A detached, unclaimed hint still wins the preferred search and then fails membership,
      // falling back to source order. Do not discard it to expose a later preferred occurrence.
      const hint = preferredQueue ? preferredQueue.peek(value) : preferred[index];
      const match =
        hint &&
        hint.value === value &&
        catalog.has(hint) &&
        !claimed.has(hint)
          ? hint
          : (fallbackQueue ??= queue(this.options)).peek(value);
      if (!match) return undefined;
      claimed.add(match);
      return match;
    });
  }

  /** Shared with every other form control: disabled (own or fieldset-cascaded) bars validation. */
  private get barredFromValidation(): boolean {
    return isBarredFromValidation(this, this.internals);
  }

  private updateValidity(): void {
    if (this.barredFromValidation) {
      // A barred control reports no violation at all, exactly like a native disabled `<select>` --
      // leaving `valueMissing` raised is what leaked `:state(invalid)` onto disabled required
      // selects, and with it the documented `:state(user-invalid)` error styling.
      this.validityController.setValidity({});
    } else if (this.required && this.effectiveSelected.length === 0) {
      this.validityController.setValidity(
        { valueMissing: true },
        () => this.localize('selectValueMissing')
      );
    } else {
      this.validityController.setValidity({});
    }
    this.reflectValidityStates();
  }

  /** Republishes the six validity custom states (`required`/`optional`, `valid`/`invalid`,
   *  `user-valid`/`user-invalid`) from whatever `ElementInternals` currently holds. Called from
   *  every path that can move either validity or the interaction flag. */
  private reflectValidityStates(): void {
    syncValidityStates(this.internals, {
      required: this.required,
      hasInteracted: this.hasInteracted,
      barred: this.barredFromValidation,
    });
    setCustomState(this.internals, 'blank', this.effectiveSelected.length === 0);
  }

  private syncFormValue(): void {
    const selected = this.effectiveSelected;
    if (!this.multiple) {
      // The restorable state is the submitted string itself -- what `formStateRestoreCallback`
      // below reads back for a single-select -- or `null` with nothing selected, so a restore can
      // never select an option whose value happens to be the empty string.
      this.internals.setFormValue(selected[0] ?? '', selected[0] ?? null);
      return;
    }
    // A FormData form value submits under the keys baked into the FormData itself, bypassing the
    // element's own `name` the way a plain string value would use it -- so an unnamed multi-select
    // must contribute nothing (matching a nameless native `<select multiple>`) rather than
    // inventing a shared key that would merge with any other unnamed select in the same form.
    const state = JSON.stringify(selected);
    if (!this.name) {
      this.internals.setFormValue(null, state);
      return;
    }
    const data = new FormData();
    for (const value of selected) data.append(this.name, value);
    this.internals.setFormValue(data, state);
  }

  /** Effective disabled state: this element's own `disabled` OR an ancestor
   *  `<fieldset disabled>`'s inherited state -- mirrors native `<input>`, whose
   *  own `disabled` IDL property/attribute is never mutated by a fieldset. */
  get effectiveDisabled(): boolean {
    return this.disabled || this._fieldsetDisabled;
  }

  formResetCallback(): void {
    this._pendingInitialValue = undefined;
    this._pendingInitialSelectedOptions = undefined;
    this.touched = false;
    this.hasInteracted = false;
    this._restoredStateActive = false;
    this._valueDirty = false;
    // An explicit default (attribute or property, even an empty or unmatched one) is authoritative;
    // only an implicit one falls back to options selected before this control initialized.
    const explicitDefault = this._defaultValueDirty || this.hasAttribute('default-value');
    const resetOptions =
      this._defaultSelectedOptions.length > 0 || explicitDefault
        ? this._defaultSelectedOptions
        : this.options.filter((option) => wasOptionInitiallySelected(option));
    if (this._defaultSelectedOptions.length === 0 && resetOptions.length > 0) {
      this._defaultSelectedOptions = [...resetOptions];
      this._defaultSelected = resetOptions.map((option) => option.value);
    }
    const defaults = new Set(resetOptions);
    for (const option of this.options) {
      option[RESET_OPTION_SELECTED_FROM_OWNER](defaults.has(option));
    }
    this.setSelection(
      [...this._defaultSelected],
      [...this._defaultSelectedOptions]
    );
  }
  formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    // Single-select persists the submitted string itself; `multiple` persists a JSON array,
    // since its own form value is a FormData whose entries the platform never hands back here.
    if (!this.multiple) {
      // No persisted state (`null`) means "nothing was ever submitted" -- an explicit clear, not
      // an attempt to select an option whose value happens to be `''`.
      this.assignValue(typeof state === 'string' ? state : undefined);
    } else {
      let restored: string[] = [];
      if (typeof state === 'string') {
        try {
          const parsed: unknown = JSON.parse(state);
          if (
            Array.isArray(parsed) &&
            parsed.every((entry) => typeof entry === 'string')
          )
            restored = parsed;
        } catch {
          // Malformed persisted state restores an empty selection.
        }
      }
      this.assignValue(restored);
    }
    this._restoredStateActive = true;
    this._valueDirty = true;
  }
  /**
   * Called by the browser when an ancestor `<fieldset disabled>` toggles.
   * Tracked separately from the consumer's own `disabled` (see
   * `effectiveDisabled`) so a consumer's explicit `disabled` survives the
   * fieldset re-enabling instead of being permanently overwritten.
   */
  formDisabledCallback(disabled: boolean): void {
    if (this.validityController?.reflectingDisabled) return;
    markVetoGuardWrite(this.selectionWriteGuard);
    const wasDisabled = this.effectiveDisabled;
    this._fieldsetDisabled = disabled;
    if (wasDisabled === this.effectiveDisabled) return;
    if (disabled) this.forceCloseOpenState();
    this.updateValidity();
    this.requestUpdate();
  }
  private markInteracted = (): void => {
    this.touched = true;
    if (this.hasInteracted) return;
    this.hasInteracted = true;
    this.reflectValidityStates();
  };

  checkValidity(): boolean {
    return this.validityController.checkValidity(() => this.updateValidity());
  }
  reportValidity(): boolean {
    return this.validityController.reportValidity(() => {
      this.updateValidity();
      // A control barred from validation (own or fieldset-cascaded `disabled`) reports nothing, so
      // nothing was revealed to the user: re-enabling it later must not open in `user-invalid`.
      if (!this.barredFromValidation) this.markInteracted();
    });
  }

  /**
   * Sets or clears a consumer-supplied validation error — the standard channel for a rejection no
   * client-side constraint can express ("that option is no longer available"). A non-empty
   * `message` raises `customError` and becomes `validationMessage`, so the control fails
   * `checkValidity()`, blocks submission, and matches `:state(invalid)`; `''` clears it.
   *
   * Clearing restores the control's own computed validity rather than forcing it valid: a
   * `required` select with nothing chosen stays `valueMissing`. The custom error also survives
   * every intrinsic recomputation in between (each selection/`required` change re-runs
   * `updateValidity()`) and a `form.reset()` — matching a native control, where only another
   * `setCustomValidity('')` clears it.
   *
   * The message is caller-supplied content, so it is used verbatim and never localized here.
   */
  setCustomValidity(message: string): void {
    this.validityController.setCustomValidity(message ?? '');
    this.reflectValidityStates();
  }

  /** Clears consumer-supplied validity and restores the current required/selection constraint. */
  resetValidity(): void {
    this.setCustomValidity('');
  }

  override disconnectedCallback(): void {
    this.adornmentObserver.disconnect();
    this.selectedWrites.clear();
    markVetoGuardWrite(this.selectionWriteGuard);
    this.listboxHidden = true;
    this.listboxRendered = false;
    this.listboxPositioned = false;
    this.releaseExternalDescription();
    this.popupController.cancel();
    super.disconnectedCallback();
    this.cleanup?.();
    this.cleanup = undefined;
    this.positionedDirection = undefined;
    this.typeBuffer.clear();
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = undefined;
    this.popupController.unbindPointer();
    // Reset so a reconnect (e.g. a drag-drop reparent) re-triggers
    // `updated()`'s `open`-driven branch -- without this, `open` stays
    // `true` across the disconnect/reconnect and `changed.has('open')` never
    // fires again, leaving the listbox rendered open with no positioning and
    // no outside-click listener.
    this.open = false;
  }

  override adoptedCallback(): void {
    markVetoGuardWrite(this.selectionWriteGuard);
    super.adoptedCallback();
    this.popupController.cancel();
    this.releaseExternalDescription();
    if (this.hasUpdated) this.syncExternalDescription();
    this.cleanup?.();
    this.cleanup = undefined;
    this.positionedDirection = undefined;
    this.listboxPositioned = false;
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = undefined;
    this.popupController.unbindPointer();
    this.typeBuffer.clear();
    // Synthetic unknown-value rows belong to the previous document; rebuild them in this one.
    this.unknownOptionCache.clear();
    this.requestUpdate();
    queueMicrotask(() => this.reconnectOpenPopup());
  }

  private collectOptions = (e: Event): void => {
    this.collectOptionsFromSlot(e.target as HTMLSlotElement);
  };

  /**
   * Reads the default slot's currently assigned `<lr-option>` elements and applies them --
   * wired as the `slotchange` handler (via `collectOptions`) for every later mutation, and called
   * once more from `firstUpdated()` for initial assignment.
   * Idempotent over an unchanged assigned-element set: `previous` below is an identity set of the
   * options already applied, so a second call that reads back the same elements finds nothing new
   * to seed and falls through to the harmless `reflectSelected()` re-sync at the end.
   */
  private collectOptionsFromSlot(slot: HTMLSlotElement): void {
    const previous = new Set(this.options);
    const previousActive = this.activeOption;
    const previousActiveRawIndex = previousActive
      ? this.options.indexOf(previousActive)
      : this.activeIndex;
    this.options = slot
      .assignedElements({ flatten: true })
      .filter(isLyraOptionElement);
    this.optionsObserved = true;
    this.adornments.clear();
    this.reconcileActiveOption(previousActive, previousActiveRawIndex);
    if (!this._defaultCaptured) {
      this._defaultCaptured = true;
      // Seed the initial selection -- and the reset default -- from
      // declarative `<lr-option selected>` markup, mirroring native
      // `<select><option selected>`. Only the *first* declared-selected
      // option matters outside `multiple` mode when several declare it,
      // mirroring lr-combobox's single-mode behavior. This is the only place
      // `_defaultSelected` is set; picking an option later (the `value`
      // setter) never redefines the reset default.
      const hasDefaultValue = this.hasAttribute('default-value');
      // An explicitly-written `defaultValue` *property* is just as authoritative as the
      // `default-value` *attribute* -- see `_defaultValueDirty`'s own doc.
      const explicitDefault = hasDefaultValue || this._defaultValueDirty;
      const defaults = authoredDefaultOptions(this.options, this.multiple);
      const allLive = this.options.filter((option) => option.selected);
      const live = this.multiple ? allLive : allLive.slice(0, 1);
      const initialLive = this.options.filter((option) =>
        wasOptionInitiallySelected(option)
      );
      const optionDirty = this.options.some((option) =>
        isOptionSelectedDirty(option)
      );
      const dirtySelected = this.options.filter(
        (option) => isOptionSelectedDirty(option) && option.selected
      );
      if (!explicitDefault) {
        const resetOptions =
          defaults.length > 0
            ? defaults
            : initialLive.length > 0
            ? initialLive
            : live;
        this._defaultSelected = resetOptions.map((option) => option.value);
        this._defaultSelectedOptions = [...resetOptions];
      } else {
        this._defaultSelectedOptions = this.resolveOccurrences(
          this._defaultSelected
        );
      }
      const fromDefaults = explicitDefault || defaults.length > 0;
      const initial = optionDirty
        ? this.multiple
          ? allLive
          : dirtySelected.slice(-1)[0]
          ? dirtySelected.slice(-1)
          : live
        : explicitDefault
        ? this._defaultSelectedOptions
        : fromDefaults
        ? defaults
        : live;
      if (
        initial.length > 0 &&
        !this._restoredStateActive &&
        !this._valueDirty
      ) {
        if (!fromDefaults || optionDirty) this._valueDirty = true;
        this.setSelection(
          initial.map((option) => option.value),
          [...initial]
        );
        return; // setSelection() already called reflectSelected()
      }
      if (optionDirty) this._valueDirty = true;
      if (explicitDefault && !this._valueDirty && !this._restoredStateActive) {
        this.setSelection(
          [...this._defaultSelected],
          [...this._defaultSelectedOptions]
        );
        return;
      }
    } else {
      // Options slotted in after the first pass (e.g. a lazily-populated
      // list appended post-connect) still declare selection the same way a
      // native `<select><option selected>` would -- seed the newest one
      // (all of them, in `multiple` mode) into the live selection instead of
      // letting reflectSelected() below strip the `selected` attribute back off.
      const newDefaults = this.options.filter(
        (option) => !previous.has(option) && option.defaultSelected
      );
      const newLive = this.options.filter(
        (option) =>
          !previous.has(option) && option.selected && !option.defaultSelected
      );
      this.refreshOptionDefaults();
      const eligible = [
        ...(!this._restoredStateActive && !this._valueDirty ? newDefaults : []),
        ...(!this._restoredStateActive ? newLive : []),
      ];
      if (eligible.length > 0) {
        const added = this.multiple ? eligible : eligible.slice(-1);
        const occurrences = this.multiple
          ? [...new Set([...this._selectedOptions, ...added])]
          : added;
        if (newLive.length > 0) this._valueDirty = true;
        this.setSelection(
          occurrences.map((option) => option.value),
          occurrences
        );
        return; // setSelection() already called reflectSelected()
      }
    }
    if (this._pendingInitialSelectedOptions !== undefined) {
      const pending = this._pendingInitialSelectedOptions;
      this._pendingInitialSelectedOptions = undefined;
      const resolving = this._resolvingPendingInitialSelection;
      this._resolvingPendingInitialSelection = true;
      try {
        this.selectedOptions = pending;
      } finally {
        this._resolvingPendingInitialSelection = resolving;
      }
      return;
    }
    this.reflectSelected();
    this.syncFormValue();
    this.updateValidity();
  }

  private refreshOptionDefaults(): void {
    if (this.hasAttribute('default-value') || this._defaultValueDirty) return;
    const defaults = authoredDefaultOptions(this.options, this.multiple);
    this._defaultSelected = defaults.map((option) => option.value);
    this._defaultSelectedOptions = [...defaults];
    if (!this._valueDirty && !this._restoredStateActive) {
      this.setSelection(
        [...this._defaultSelected],
        [...this._defaultSelectedOptions]
      );
    }
  }

  private reflectSelected(): void {
    // Re-resolve first: an option list that changed under us (slotchange, a removed row) can
    // leave a stale element behind, and the light-DOM `selected` reflection below has to follow
    // whatever is actually slotted now.
    this._selectedOptions = this.resolveOccurrences(
      this._selected,
      this._selectedOptions
    );
    this._selectedValuesByOption = new Map(
      this._selectedOptions.map((option) => [option, option.value])
    );
    for (const option of this.options) {
      option[SET_OPTION_SELECTED_FROM_OWNER](this._selectedValuesByOption.has(option));
    }
  }

  /**
   * Commits (or, in `multiple` mode, toggles off) a value that no option claims, from its own
   * synthetic listbox row. In single mode the value is already the selection, so this is the
   * documented re-pick case: `lr-activate` fires, `change`/`input` deliberately do not.
   */
  private selectUnknownValue(value: string): void {
    if (this.selectionRequestDispatching || isLiveDisabled(this)) return;
    if (this.multiple) {
      const index = this._selected.indexOf(value);
      const values = index >= 0
        ? this._selected.filter((_, position) => position !== index)
        : [...this._selected, value];
      this.requestSelection(values, this.resolveOccurrenceSlots(values, this._selectedOptions), () => {
        this.emitValueEvents();
        this.emit('lr-activate', { value });
      });
      return;
    }
    void this.hide();
    this.emit('lr-activate', { value });
  }

  /** The matched label for one committed value, or `undefined` when no live option currently
   *  declares it -- the shared lookup behind both `labelFor()` and `isUnknownValue()`. */
  private resolvedLabelFor(value: string, occurrenceIndex = 0): string | undefined {
    const slot = this.selectedSlots[occurrenceIndex];
    const option =
      (slot?.value === value ? slot : undefined) ??
      this.selectedIndex.values.get(value) ??
      this.optionIndex.values.get(value);
    return option && (option.label || option.value);
  }

  /** The label to show for one committed value: the selected occurrence's own label, else any
   *  option sharing that value, else -- while `loading` -- the localized loading placeholder, else
   *  the raw value (a programmatic write with no matching row). */
  private labelFor(value: string, occurrenceIndex = 0): string {
    const resolved = this.resolvedLabelFor(value, occurrenceIndex);
    if (resolved !== undefined) return resolved;
    // Not yet known whether this value is genuinely unmatched or its catalog just hasn't mounted
    // yet -- see isUnknownValue(). getUnknownLabel is reserved for a value already known to be
    // unmatched, exactly like the raw-value fallback below it.
    if (this.loading) return this.localize('loading');
    // Unmatched only, so the hook can never override a real option's own label. `getTag` cannot
    // serve this case -- it is handed a matched option, which by definition does not exist here.
    const override = this.optionsObserved ? this.unknownLabelOverride(value) : undefined;
    return override !== undefined && override.trim().length > 0 ? override : value;
  }

  /** The consumer's `getUnknownLabel()` answer, or `undefined` when it is not a function, throws or
   *  returns anything but a string -- a broken hook falls back to the raw value instead of taking
   *  the whole render down with it. */
  private unknownLabelOverride(value: string): string | undefined {
    const hook: unknown = this.getUnknownLabel;
    if (typeof hook !== 'function') return undefined;
    try {
      const label: unknown = hook.call(this, value);
      return typeof label === 'string' ? label : undefined;
    } catch {
      return undefined;
    }
  }

  /** The consumer's `getTag()` chip, or `NO_CUSTOM_TAG` when it is not a function or throws, so the
   *  built-in chip (with its remove button) renders instead of an empty or crashed tag row. */
  private customTag(option: LyraOption, position: number): unknown {
    const renderer: unknown = this.getTag;
    if (typeof renderer !== 'function') return NO_CUSTOM_TAG;
    try {
      return renderer.call(this, option, position);
    } catch {
      return NO_CUSTOM_TAG;
    }
  }

  /** Whether a committed value matches no currently-slotted `<lr-option>` -- a stale value from
   *  before an option was removed, or a programmatic `value`/`defaultValue` assignment that never
   *  matched anything. Drives the dashed/italic "not in catalog" presentation in `render()`, so a
   *  genuinely unresolved value never leaks its raw string with no explanation, while
   *  `resolvedLabelFor()` keeps the raw value itself fully reachable through `labelFor()`/`value`.
   *
   *  Suppressed entirely while `loading` is `true`: an unresolved value in that window simply
   *  hasn't had its matching `<lr-option>` mount yet, which is "not yet known", not "genuinely
   *  unknown" -- see `labelFor()`'s own loading-placeholder fallback, which this has to agree with
   *  so the trigger/tag text and the "not in catalog" badge are never shown at the same time. */
  private isUnknownValue(value: string, occurrenceIndex = 0): boolean {
    // An empty value no option claims is "nothing selected", never a stale catalog entry.
    if (!this.optionsObserved || this.loading || value === '') return false;
    return this.resolvedLabelFor(value, occurrenceIndex) === undefined;
  }

  /**
   * The sole available option, when `autoCommitSingleOption` is set and
   * there's exactly one. Opening a one-row popup to pick the only available choice is pure
   * friction with no real decision behind it, so an opted-in single-option select skips the
   * popup entirely -- see `onTriggerClick`/`onKeyDown`, which commit this option directly on
   * activation instead of opening the listbox, and `render()`, which drops the popup-trigger
   * ARIA semantics (`role="combobox"`, `aria-haspopup`, `aria-expanded`, the chevron) in favor
   * of a plain button's, since no popup can ever appear while this getter returns a value.
   * Returns `undefined` whenever `autoCommitSingleOption` is `false` (the default), regardless
   * of option count, so the normal combobox trigger renders unconditionally. Does not affect
   * `value`/validity defaults in any way -- an unselected single-option select stays unselected
   * until the trigger is actually activated, exactly like the multi-option case.
   */
  private get onlyOption(): LyraOption | undefined {
    if (!this.autoCommitSingleOption) return undefined;
    // Authored options only: a synthetic unmatched-value row is not a choice the author offered,
    // so it must never turn a one-option select into a two-option one (or vice versa). Stops at
    // the second available option, so a large catalog costs at most a scan to that point.
    let only: LyraOption | undefined;
    for (const option of this.options) {
      if (!isCatalogOptionAvailable(option, this)) continue;
      if (only) return undefined;
      only = option;
    }
    return only;
  }

  /** The available rows, read live on every call. Availability is not memoized: an option's own
   *  `disabled`/`hidden`/`inert`/`aria-*` state, or a wrapper's, can change in the same task as the
   *  key press that reads it, long before any option-change notification arrives, so a cached
   *  answer would let the cursor land on (and Enter try to commit) a row that is no longer
   *  available. Bounded by the rendered row window (see `maxRender`). */
  private navigableOptions(options: readonly LyraOption[] = this.listboxOptions): LyraOption[] {
    return options.filter((option) => isCatalogOptionAvailable(option, this));
  }

  /**
   * Detached `<lr-option>` instances standing in for committed values no slotted option claims,
   * keyed by value and rebuilt only when that set changes.
   *
   * Real elements rather than a parallel row shape, because everything that drives this listbox --
   * `navigableOptions()`, the roving `activeIndex`, type-ahead, `renderRows()` and the delegated
   * click path -- is written against `LyraOption`. Giving the synthetic row the same type is what
   * makes it keyboard-reachable for free instead of a pointer-only decoration.
   *
   * They are deliberately NOT in `this.options`: that array is the authored option set, and
   * `resolveOccurrences()` resolves `selectedOptions` out of it. Adding them there would make the
   * unmatched value resolve to an option, which is precisely the condition this feature exists to
   * report, and would leak a component-owned element through the public `selectedOptions`.
   */
  private unknownOptionCache = new Map<string, LyraOption>();

  private get unknownValues(): string[] {
    if (!this.withUnknownOption) return [];
    // One synthetic row per distinct value: a repeated stale value is still one listbox choice.
    return [...new Set(this._selected.filter((value, index) => this.isUnknownValue(value, index)))];
  }

  private get unknownOptions(): LyraOption[] {
    const values = this.unknownValues;
    if (values.length === 0) {
      this.unknownOptionCache.clear();
      return [];
    }
    const retained = new Set(values);
    for (const key of this.unknownOptionCache.keys()) {
      if (!retained.has(key)) this.unknownOptionCache.delete(key);
    }
    return values.map((value) => {
      let option = this.unknownOptionCache.get(value);
      if (!option) {
        // createElement (never createElementNS): a namespaced custom element never upgrades.
        option = this.ownerDocument.createElement(tag('option')) as LyraOption;
        this.unknownOptionCache.set(value, option);
      }
      option.value = value;
      option.label = this.labelFor(value);
      return option;
    });
  }

  /** The option set the listbox renders and navigates: the authored options plus any synthetic
   *  unmatched-value rows. */
  private get optionWindow(): { rows: readonly LyraOption[]; overflow: number } {
    return this.memo.get('window', [this.callbackRefreshEpoch, this.options, this._selected, this._selectedOptions, this.activeOption,
      this.maxRender, this.withUnknownOption, this.loading, this.optionsObserved, this.getUnknownLabel, this.effectiveLocale, this.strings], () => {
      const unknown = this.unknownOptions;
      const all = unknown.length ? [...this.options, ...unknown] : this.options;
      return capOptionRows(all, this.maxRender,
        [...(this.activeOption ? [this.activeOption] : []), ...this._selectedOptions, ...unknown]);
    });
  }

  private get listboxOptions(): readonly LyraOption[] { return this.optionWindow.rows; }

  /** Updates the numeric active-descendant cursor and its stable option identity together. */
  private setActiveIndex(
    next: number,
    navigable: LyraOption[] = this.navigableOptions()
  ): void {
    if (next < 0 || navigable.length === 0) {
      this.activeIndex = -1;
      this.activeOption = undefined;
      return;
    }
    const index = Math.min(next, navigable.length - 1);
    this.activeIndex = index;
    this.activeOption = navigable[index];
  }

  /** Keeps the active option by identity when possible. If it disappeared or became unavailable,
   *  choose the nearest navigable row around its former raw collection position, preferring the
   *  following row on an equal-distance tie, then fall back to no active descendant. */
  private reconcileActiveOption(
    previousActive: LyraOption | undefined,
    previousRawIndex: number
  ): void {
    if (!previousActive && this.activeIndex < 0) return;
    const navigable = this.navigableOptions();
    if (previousActive) {
      const preservedIndex = navigable.indexOf(previousActive);
      if (preservedIndex >= 0) {
        this.setActiveIndex(preservedIndex, navigable);
        return;
      }
    }
    if (navigable.length === 0) {
      this.setActiveIndex(-1, navigable);
      return;
    }
    const pivot = Math.max(0, previousRawIndex);
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    let nearestRawIndex = -1;
    const rawPositions = positionIndex(this.listboxOptions);
    navigable.forEach((option, index) => {
      const rawIndex = rawPositions.get(option)!;
      const distance = Math.abs(rawIndex - pivot);
      if (
        distance < nearestDistance ||
        (distance === nearestDistance &&
          rawIndex >= pivot &&
          nearestRawIndex < pivot)
      ) {
        nearestIndex = index;
        nearestDistance = distance;
        nearestRawIndex = rawIndex;
      }
    });
    this.setActiveIndex(nearestIndex, navigable);
  }

  private readonly selectedWrites = new SelectedWriteQueue<LyraOption>(writes => {
    if (!this.isConnected) return;
    const members = this.optionIndex.members;
    if (!this.multiple) {
      const { value, option } = resolveSingleSelectedWrite(
        { value: this._selected[0], option: this._selectedOptions[0] }, writes, candidate => members.has(candidate),
      );
      this.setSelection(value === undefined ? [] : [value], option ? [option] : []);
      return;
    }
    const committed = this._selectedValuesByOption;
    const occurrences = resolveOccurrences(this._selected, committed.keys(), option => committed.get(option)!);
    const next = resolveMultipleSelectedWrites(this._selected, occurrences, writes, option => members.has(option));
    this.setSelection(next.values, next.occurrences);
  });

  private optionRefreshPending = false;
  private optionRefreshDeferred = false;

  private flushOptionRefresh(): void {
    // Read the active row now, not at notification time: keyboard moves made in between stand.
    const previousActive = this.activeOption;
    const previousActiveRawIndex = previousActive
      ? this.options.indexOf(previousActive)
      : this.activeIndex;
    this.refreshOptionDefaults();
    this.reflectSelected();
    this.options = [...this.options];
    this.reconcileActiveOption(previousActive, previousActiveRawIndex);
  }

  private onOptionChange = (e: Event): void => {
    e.stopPropagation();
    const option = e.composedPath().find(isLyraOptionElement);
    if (isOptionSelectedWrite(e) && isLyraOptionElement(option) && this.optionIndex.members.has(option)) {
      markVetoGuardWrite(this.selectionWriteGuard);
      this._valueDirty = true;
      this._restoredStateActive = false;
      this.selectedWrites.record(option, { selected: option.selected, value: option.value });
      return;
    }
    if (isLyraOptionElement(option)) this.adornments.refresh(option);
    // Many options notify together during mounting or a catalog metadata refresh. Reconcile the
    // complete catalog once per microtask batch; live selected writes use their own batched reconciliation.
    if (this.optionRefreshPending) return;
    this.optionRefreshPending = true;
    queueMicrotask(() => {
      this.optionRefreshPending = false;
      if (!this.isConnected) {
        this.optionRefreshDeferred = true;
        return;
      }
      this.flushOptionRefresh();
    });
  };

  /** Opens the listbox and resolves after `lr-after-show`. */
  show(): Promise<void> {
    if (this.open || isLiveDisabled(this)) return Promise.resolve();
    const settled = this.popupController.wait(true);
    this.open = true;
    return settled;
  }
  /** Closes the listbox and resolves after `lr-after-hide`. */
  hide(): Promise<void> {
    if (!this.open) return Promise.resolve();
    const settled = this.popupController.wait(false);
    this.open = false;
    return settled;
  }

  private positionListbox(): void {
    this.cleanup?.();
    this.cleanup = undefined;
    this.positionedDirection = this.effectiveDirection;
    const anchor = this.renderRoot.querySelector(
      '[part="trigger"]'
    ) as HTMLElement | null;
    const listbox = this.renderRoot.querySelector(
      '[part="listbox"]'
    ) as HTMLElement | null;
    if (!anchor || !listbox) return;
    this.placedTopLayer = syncTopLayerRelease(listbox, this.placedTopLayer, this.topLayer);
    this.cleanup = place(anchor, listbox, {
      placement: rtlAwarePlacement(this.placement, this),
      ...topLayerPlacement(
        this.topLayer,
        resolveEffectivePositioningStrategy(this, this.strategy.authored, 'absolute'),
      ),
      sync: this.sync,
    });
    const operation = this.cleanup;
    void operation.ready.then((positioned) => {
      if (this.cleanup !== operation || !this.open || !this.isConnected) return;
      if (!positioned) {
        this.restoreFocusOnClose = false;
        const generation = this.openStateGeneration + 1;
        this.forceCloseOpenState();
        // An unplaceable listbox cannot honour a veto, but the author still learns it closed.
        emitPopupEvent(this, 'lr-hide', false);
        void this.updateComplete.then(() => {
          if (!this.open && this.openStateGeneration === generation) emitPopupEvent(this, 'lr-after-hide', false);
        });
        return;
      }
      this.listboxPositioned = true;
      this.revealActiveOption();
    });
  }

  /** Reveal only the active row inside this listbox; never scroll page ancestors or move focus. */
  private revealActiveOption(): void {
    if (!this.isConnected || !this.open || !this.listboxPositioned || !this.cleanup) return;
    const listbox = this.renderRoot.querySelector<HTMLElement>('[part="listbox"]');
    const activeId = this.triggerElement?.getAttribute('aria-activedescendant');
    const row = listbox?.querySelector<HTMLElement>('[part="option"][data-active]');
    if (listbox && row && activeId && row.id === activeId) revealRow(listbox, row);
  }

  private activateListboxOverlay(): void {
    this.cleanup?.();
    this.cleanup = undefined;
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.restoreFocusOnClose = true;
    this.overlayHandle = activateNonmodalOverlay({
      host: this,
      panel: () =>
        this.renderRoot.querySelector('[part="listbox"]') as HTMLElement | null,
      onEscape: () => void this.hide(),
      onBackdrop: () => {
        this.restoreFocusOnClose = false;
        void this.hide();
      },
      restoreFocusTo: this.triggerElement ?? null,
    });
    this.popupController.bindPointer();
    this.positionListbox();
  }

  private teardownListboxOverlay(
    restoreFocus = this.restoreFocusOnClose
  ): void {
    this.cleanup?.();
    this.cleanup = undefined;
    this.positionedDirection = undefined;
    this.overlayHandle?.deactivate({ restoreFocus });
    this.overlayHandle = undefined;
    this.popupController.unbindPointer();
    this.restoreFocusOnClose = true;
  }

  private reconnectOpenPopup(): void {
    if (!this.isConnected || !this.open) return;
    this.activateListboxOverlay();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed); // no-op in LyraElement/ReactiveElement today, but a future mixin's
    // updated() layered under this class must still run.
    this.syncExternalDescription();
    if (changed.has('multiple')) this.observeAdornments();
    const suppressOpenLifecycle =
      changed.has('open') &&
      this.suppressedOpenLifecycleGeneration === this.openStateGeneration;
    const shouldRefreshPosition =
      this.open &&
      this.isConnected &&
      (changed.has('placement') ||
        changed.has('positioningStrategy') ||
        changed.has('topLayer') ||
        // `sync` is the one placement option that writes inline sizing onto the listbox, so
        // dropping it has to re-run place() -- the positioner releases the width it owns on the
        // next setup, and nothing else would ever clear it.
        changed.has('sync') ||
        this.positionedDirection !== this.effectiveDirection);
    // A vetoed transition already put `open` back during willUpdate(), so `changed` still names it
    // while nothing about the state actually moved: tearing down and rebuilding the popup
    // machinery here would undo the veto it was meant to honour.
    if (changed.has('open') && !this.openVetoed) {
      // All `open`-driven side effects (positioning and the click-outside listener) live here
      // rather than in show()/hide() so they run however `open` became true -- via
      // show()/hide()'s own user-interaction paths, or a consumer/test
      // setting `el.open` directly, which bypasses both entirely. The lr-show/lr-hide veto point
      // itself runs one step earlier, in willUpdate().
      if (this.open && this.isConnected) {
        this.activateListboxOverlay();
        // Don't settle a "show" transition for markup that's simply
        // rendering open for the first time (e.g. `<lr-select open>`) --
        // only for an actual closed-to-open transition.
        if (!this._isFirstUpdate && !suppressOpenLifecycle) {
          void this.settleTransition('lr-after-show');
        }
      } else if (!this.open) {
        this.teardownListboxOverlay();
        if (!this._isFirstUpdate && !suppressOpenLifecycle) {
          void this.settleTransition('lr-after-hide');
        }
      } else {
        this.teardownListboxOverlay(false);
      }
    } else if (changed.has('open') && this.openVetoed) {
      this.restoreFocusOnClose = true;
      if (shouldRefreshPosition) this.positionListbox();
    } else if (shouldRefreshPosition) {
      // Live positioning-option changes update the existing overlay entry in place. Re-registering
      // it would incorrectly promote the select to the top of the stack and refire lifecycle.
      this.positionListbox();
    }
    if (changed.has('activeIndex') || changed.has('options') || changed.has('listboxPositioned')) {
      this.revealActiveOption();
    }
    this.toggleAttribute(
      'data-invalid',
      !this.barredFromValidation && this.touched && !this.internals.validity.valid
    );
    if (changed.has('open')) {
      this.pendingOpenTransitionStart = undefined;
      this.suppressedOpenLifecycleGeneration = undefined;
    }
  }

  private observeAdornments(): void {
    if (!this.multiple) {
      this.adornmentObserver.clear();
      return;
    }
    for (const name of ['start', 'end']) {
      const node = this.renderRoot.querySelector(`[part="${name}"]`);
      // The initial observation delivers once, which performs the first measurement.
      if (node) this.adornmentObserver.observe(node);
    }
  }

  /** Writes each adornment's inline size as a private inset the chip-row rules read: plus the
   *  trigger gap that follows `start`, or the gaps on both sides of `end`. Layout pixels, so a
   *  scaled ancestor does not shrink it. CSSOM custom properties, never a style attribute. */
  private measureAdornmentInsets(): void {
    const control = this.renderRoot.querySelector<HTMLElement>('.control');
    if (!control) return;
    for (const name of ['start', 'end']) {
      const node = this.renderRoot.querySelector<HTMLElement>(`[part="${name}"]`);
      const size = node && !node.hidden ? layoutAxisExtent(node, 'width').size : 0;
      const gap = 'var(--lr-select-gap, var(--_lr-select-gap))';
      control.style.setProperty(
        `--_lr-select-${name}-inset`,
        size > 0 ? `calc(${size}px + ${gap}${name === 'end' ? ` + ${gap}` : ''})` : '0px',
      );
    }
  }

  private settleTransition(event: 'lr-after-show' | 'lr-after-hide'): Promise<void> {
    return this.popupController.settle(event, {
      waitForPosition: () => waitForDeferredPlacement(() => this.cleanup),
      conceal: () => { this.listboxHidden = true; this.listboxRendered = false; },
    });
  }

  /** Dispatches the native value-change pair and prefixed aliases. `input`/`change` stay deliberately unprefixed -- this
   *  control is a direct `<select>` counterpart, so its value-change events keep `<select>`'s own
   *  naming instead of the `lr-` prefix `<lr-slider>` uses for its analogous rename. See the class
   *  doc's `change` entry for the full rule. The prefixed aliases carry `detail: { value, previousValue, data }`. */
  private emitValueEvents(): void {
    // Pinned to the un-narrowed class. Inside the class body `Multiple` is an unresolved type
    // parameter, which leaves the detail type an unresolved conditional that no concrete argument
    // list can be checked against -- the same reason `<lr-popover>`'s own lifecycle emits resolve
    // against its base event map. The constraint already guarantees the payload's shape.
    const self = this as unknown as LyraSelect<boolean>;
    const data = this.selectedData;
    const value = self.value;
    const previousValue = this.previousValue as LyraPickerDetailValue<boolean>;
    dispatchNativeInputEvent(this);
    self.emit('lr-input', { value, previousValue, data });
    dispatchNativeEvent(this, 'change');
    self.emit('lr-change', { value, previousValue, data });
  }

  /**
   * This component's own channel for writing `value`.
   *
   * The public accessor is narrowed by `Multiple`, and inside the class body that parameter is
   * unresolved -- so no concrete `string` or `string[]` is assignable to it, even though every
   * value written here is one of the two. One documented cast in one place, rather than a dozen at
   * the call sites; the runtime path is the public setter, unchanged.
   */
  private assignValue(next: string | string[] | null | undefined): void {
    this.value = next as LyraPickerValue<Multiple> | null | undefined;
  }

  private assignDefaultValue(next: string | string[] | null | undefined): void {
    this.defaultValue = next as LyraPickerValue<Multiple> | null | undefined;
  }

  private readonly selectionWriteGuard = new VetoWriteGuard();
  private selectionRequestDispatching = false;

  /** A user proposal owns no state until listeners accept it and its option occurrences remain live. */
  private requestSelection(
    values: string[],
    preferred: Array<LyraOption | undefined>,
    afterCommit: () => void,
    available: (liveOptions: ReadonlySet<Element>) => boolean = () => true,
  ): boolean {
    if (this.selectionRequestDispatching || isLiveDisabled(this)) return false;
    const multiple = this.multiple;
    const document = this.ownerDocument;
    const connected = this.isConnected;
    const open = this.open;
    const slots = this.resolveOccurrenceSlots(values, preferred);
    const data = slots.map((option) => option?.data);
    // The proposal is described exactly as `value`/`selectedData` will read once committed: a
    // hidden `''` entry no option claims never appears in it.
    const visible = this.selectionEntries(values);
    const value = multiple ? visible.map((entry) => entry.value) : visible[0]?.value ?? '';
    const requestData = visible.map((entry) => data[entry.index]);
    const previousValue = this.value;
    // Match the un-narrowed event projection used by emitValueEvents; Multiple is unresolved here.
    const self = this as unknown as LyraSelect<boolean>;
    let committed = false;
    this.selectionRequestDispatching = true;
    try {
      requestThenCommit({
        requestDetail: { value, previousValue, data: requestData },
        guard: this.selectionWriteGuard,
        emitRequest: (detail, init: { cancelable: true }) => self.emit('lr-change-request', detail, init),
        commit: () => {
          // Slot assignment is synchronous even when the cached catalog's slotchange is pending.
          const liveOptions = new Set(this.renderRoot.querySelector<HTMLSlotElement>('slot:not([name])')
            ?.assignedElements({ flatten: true }) ?? []);
          if (isLiveDisabled(this) || this.multiple !== multiple || this.ownerDocument !== document ||
              this.isConnected !== connected || this.open !== open || !available(liveOptions)) return;
          if (slots.some((option, index) => option &&
              (!liveOptions.has(option) ||
               option.value !== values[index] || !Object.is(option.data, data[index])))) return;
          this.hasInteracted = true;
          this._restoredStateActive = false;
          this._valueDirty = true;
          this.setSelection(values, preferred);
          committed = true;
          afterCommit();
        },
      });
    } finally {
      this.selectionRequestDispatching = false;
    }
    return committed;
  }

  private selectOption(option: LyraOption): void {
    if (this.selectionRequestDispatching || isLiveDisabled(this) || !isCatalogOptionAvailable(option, this)) return;
    if (this.unknownOptionCache.get(option.value) === option) {
      this.selectUnknownValue(option.value);
      return;
    }
    const value = option.value;
    const available = (liveOptions: ReadonlySet<Element>) => liveOptions.has(option) &&
      option.value === value && isCatalogOptionAvailable(option, this);
    if (this.multiple) {
      const currentSlots = this.resolveOccurrenceSlots(this._selected, this._selectedOptions);
      const selectedIndex = currentSlots.indexOf(option);
      const selected = selectedIndex >= 0;
      const occurrences = selected
        ? currentSlots.filter((_, index) => index !== selectedIndex)
        : [...currentSlots, option];
      const values = selected
        ? this._selected.filter((_, index) => index !== selectedIndex)
        : [...this._selected, value];
      this.requestSelection(values, occurrences, () => {
        this.emitValueEvents();
        this.emit('lr-activate', { value });
      }, available);
      return;
    }
    const changed = option !== this._selectedOptions[0] || value !== this._selected[0];
    if (!changed) {
      void this.hide();
      this.emit('lr-activate', { value });
      return;
    }
    this.requestSelection([value], [option], () => {
      void this.hide();
      this.emitValueEvents();
      this.emit('lr-activate', { value });
    }, available);
  }

  /** Removes one occurrence, rather than collapsing every row sharing its public string value. */
  private removeValueAt(index: number): boolean {
    if (isLiveDisabled(this) || index < 0 || index >= this._selected.length) return false;
    return this.requestSelection(
      this._selected.filter((_, candidateIndex) => candidateIndex !== index),
      this.resolveOccurrenceSlots(this._selected, this._selectedOptions)
        .filter((_, candidateIndex) => candidateIndex !== index),
      () => this.emitValueEvents(),
    );
  }

  /** A canceled clear leaves the selection, form state, and clear notification untouched. */
  private clear(button?: HTMLElement): void {
    // Nothing visible to clear: a hidden `''` entry alone is not a selection worth announcing.
    if (isLiveDisabled(this) || this.effectiveSelected.length === 0) return;
    this.requestSelection([], [], () => {
      this.emitValueEvents();
      this.emit('lr-clear');
      if (!this._selected.length && !isLiveDisabled(this) && button?.matches(':focus')) this.triggerElement?.focus();
    });
  }

  /** `index` is the raw `_selected` slot the chip renders; `position` is the chip's own place among
   *  the rendered remove buttons, which focus returns to after the removal. */
  private removeTag(value: string, index: number, position: number, event: Event): void {
    event.stopPropagation();
    if (this._selected[index] !== value) return;
    const retainsFocus = captureFocusContinuity(this);
    if (!this.removeValueAt(index)) return;
    void this.updateComplete.then(() => {
      if (!retainsFocus()) return;
      const buttons = [
        ...this.renderRoot.querySelectorAll<HTMLButtonElement>(
          '[part~="tag__remove-button"]'
        ),
      ];
      (
        buttons[Math.min(position, buttons.length - 1)] ?? this.triggerElement
      )?.focus();
    });
  }

  private onTriggerClick = (): void => {
    if (isLiveDisabled(this)) return;
    if (this.onlyOption) return this.selectOption(this.onlyOption);
    if (this.open) void this.hide();
    else void this.show();
  };

  private onTriggerBlur = (event: FocusEvent): void => {
    // A disable-forced blur (the platform blurring a focused native control the instant it
    // becomes disabled -- plain HTML behavior, not specific to custom elements) is not a real
    // user interaction and must not mark the field touched: depending on exact timing, doing so
    // could reenter an in-flight Lit update and trip Lit's dev-mode "scheduled an update after an
    // update completed" warning. This is the same fix as `<lr-input>`'s `onBlur`.
    // `:disabled` leads `effectiveDisabled` while a fieldset's forced blur is being delivered.
    if (!isLiveDisabled(this)) {
      this.touched = true;
      this.hasInteracted = true;
      this.reflectValidityStates();
    }
    // Tabbing away must leave focus on its new target.
    if (this.open) this.restoreFocusOnClose = false;
    void this.hide();
    relayNativeEvent(this, event);
  };

  private onTriggerFocus = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  /**
   * Standard listbox type-ahead: moves to the next available option whose
   * label starts with the accumulated buffer, cycling from just after the
   * "current" option (the active row while open, the selected value while
   * closed). While open this only moves `activeIndex` (a highlight, matching
   * Arrow-key nav -- Enter/click still commits it); while closed there's no
   * highlight to show, so it commits immediately, matching a native
   * `<select>`'s closed-state type-ahead.
   */
  private typeAhead(char: string): void {
    this.typeBuffer.add(char, this.effectiveLocale);

    const navigable = this.navigableOptions();
    if (!navigable.length) return;
    const currentOption = this.open
      ? navigable[this.activeIndex]
      : this._selectedOptions[this._selectedOptions.length - 1];
    const currentIndex = navigable.indexOf(currentOption as LyraOption);
    // The shared buffer owns the search order: a single key cycles from just after the current
    // option, while a narrowing multi-key prefix starts AT it, so "b" then "a" keeps "Banana"
    // instead of skipping to "Bandana". Closed multiple mode only considers unselected occurrences.
    // Labels are read once per catalog generation and locale (availability is still checked live),
    // so repeated keys in a large catalog never re-read every option's label.
    const labels = this.memo.get('typeAheadLabels', [this.listboxOptions, this.effectiveLocale], () =>
      new Map(this.listboxOptions.map((option) => [option, option.label])));
    const match = this.typeBuffer.match(
      navigable,
      currentIndex,
      (option) => labels.get(option) ?? option.label,
      this.effectiveLocale,
      (option) => this.open || !this.multiple || !this.selectedIndex.members.has(option),
      this.typeAheadMemo,
    );
    if (match === null) return;
    const candidate = navigable[match]!;
    if (this.open) this.setActiveIndex(match, navigable);
    else this.selectOption(candidate);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    // `:disabled` (an ancestor fieldset) leads the re-rendered `disabled` trigger.
    if (e.defaultPrevented || shouldIgnoreNavigationKey(e) || isLiveDisabled(this)) return;
    const navigable = this.navigableOptions();
    const move = (): number | null => resolveListMove(e, {
      count: navigable.length,
      current: this.activeIndex,
      orientation: 'vertical',
      wrap: false,
      clamp: true,
      backwardFromMissing: 'first',
    });
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (this.onlyOption) return this.selectOption(this.onlyOption);
        if (!this.open) {
          void this.show();
          return;
        }
        this.setActiveIndex(move() ?? -1, navigable);
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (this.onlyOption) return this.selectOption(this.onlyOption);
        if (!this.open) {
          void this.show();
          return;
        }
        this.setActiveIndex(move() ?? -1, navigable);
        break;
      case 'Enter':
      case ' ':
        // When closed, let the button's native Enter/Space activation fire
        // its own `click` handler (onTriggerClick) to open -- only intercept
        // here to commit/dismiss while already open, so that synthesized
        // click doesn't also re-toggle it shut.
        if (this.open) {
          e.preventDefault();
          const active = navigable[this.activeIndex];
          if (this.activeIndex >= 0 && active) {
            this.selectOption(active);
          } else {
            void this.hide();
          }
        }
        break;
      case 'Escape':
        if (
          this.open &&
          (!this.overlayHandle?.isActive() || this.overlayHandle.isTopmost())
        ) {
          e.preventDefault();
          void this.hide();
        }
        break;
      case 'Home':
        if (this.open) {
          e.preventDefault();
          this.setActiveIndex(move() ?? -1, navigable);
        }
        break;
      case 'End':
        if (this.open) {
          e.preventDefault();
          this.setActiveIndex(move() ?? -1, navigable);
        }
        break;
      case 'Backspace':
      case 'Delete':
        // The trigger keeps the native select-style Backspace/Delete shortcut even though the
        // sibling tag row now also provides independently-focusable remove buttons.
        if (this.multiple && this.effectiveSelected.length > 0) {
          e.preventDefault();
          // The last VISIBLE selection, never a hidden `''` entry behind it.
          const last = this.selectionEntries().at(-1);
          if (last) this.removeValueAt(last.index);
        }
        break;
      default:
        if (this.typeBuffer.accepts(e)) {
          // The character belongs to this trigger, even when an editable selection remains elsewhere.
          e.preventDefault();
          this.typeAhead(e.key);
        }
        break;
    }
  };

  // Delegated onto [part="listbox"] (see render()) rather than one closure
  // pair allocated per option per render -- resolves the target row via
  // closest('[part="option"]') + a data-value lookup, mirroring lr-combobox.
  private onListboxMouseDown = (e: MouseEvent): void => {
    // Keep focus on the trigger for every listbox surface, including group headings, padding and
    // scrollbar space. The delegated click path still commits only a real option.
    e.preventDefault();
  };

  private onListboxClick = (e: MouseEvent): void => {
    const optionEl = (e.target as HTMLElement).closest(
      '[part="option"]'
    ) as HTMLElement | null;
    const index = Number(optionEl?.dataset['index']);
    if (!Number.isInteger(index)) return;
    const option = this.listboxOptions[index];
    if (option) this.selectOption(option);
  };

  private renderRows(
    options: readonly LyraOption[],
    activeId: string,
    navigable: readonly LyraOption[]
  ): TemplateResult[] {
    const out: TemplateResult[] = [];
    const chosen = new Set(this._selectedOptions);
    // The same availability pass keyboard navigation used for this render.
    const available = new Set(navigable);
    let currentGroup: string | undefined;
    let groupRows: TemplateResult[] = [];
    let groupIndex = 0;
    const flushGroup = (): void => {
      if (groupRows.length === 0) return;
      if (currentGroup) {
        const labelId = `${this.listId}-group-${groupIndex++}`;
        out.push(html`<div role="group" aria-labelledby=${labelId}>
          <div id=${labelId} class="group-label" part="group-label">${currentGroup}</div>
          ${groupRows}
        </div>`);
      } else {
        out.push(...groupRows);
      }
      groupRows = [];
    };
    options.forEach((o, i) => {
      if (o.group !== currentGroup) {
        flushGroup();
        currentGroup = o.group;
      }
      const id = `${this.listId}-opt-${i}`;
      const unknown = this.unknownOptionCache.get(o.value) === o;
      // A synthetic row IS the committed value, so it announces as selected even though
      // `selectedOptions` deliberately never resolves to it -- see `unknownOptions`.
      const selected = unknown || chosen.has(o);
      const adornments = this.adornments.get(o);
      groupRows.push(
        html`<div
          part="option"
          id=${id}
          role="option"
          data-index=${i}
          data-value=${o.value}
          ?data-unknown-value=${unknown}
          title=${o.title || nothing}
          aria-selected=${selected ? 'true' : 'false'}
          aria-disabled=${available.has(o) ? 'false' : 'true'}
          ?data-active=${id === activeId}
        >
          ${adornments.start
            ? renderInertPresentation(adornments.start, { part: 'option-start' })
            : ''}
          ${o.dotColor
            ? html`<span
                part="option-dot"
                style=${styleMap({ background: sanitizeCssColor(o.dotColor) ?? 'transparent' })}
              ></span>`
            : ''}
          <span part="option-label">
            <span>${bdi(o.label || o.value)}</span>
            ${o.sub ? html`<span part="option-sub">${bdi(o.sub)}</span>` : ''}
          </span>
          ${unknown
            ? html`<span part="option-badge">${this.localize('notInCatalog')}</span>`
            : ''}
          ${adornments.end
            ? renderInertPresentation(adornments.end, { part: 'option-end' })
            : ''}
        </div>`
      );
    });
    flushGroup();
    return out;
  }

  /** One selected value's chip. `getTag` replaces the whole built-in chip so a consumer owns the
   * markup (and re-declares parts/removal behavior if desired); a returned string renders as text,
   * never as markup. Built-in remove buttons are siblings of the trigger, never nested inside it. */
  private renderTag(value: string, index: number, position: number): unknown {
    const slot = this.selectedSlots[index];
    const option = (slot?.value === value ? slot : undefined) ?? this.optionIndex.values.get(value);
    if (option) {
      const custom = this.customTag(option, position);
      if (custom !== NO_CUSTOM_TAG) return custom;
    }
    const label = this.labelFor(value, index);
    const unknown = this.isUnknownValue(value, index);
    return html`<span part="tag tag__base" title=${option?.title || nothing} ?data-unknown-value=${unknown}>
      <span part="tag-label"
        ><span part="tag__content" aria-hidden="true">${label}</span
        >${unknown
          ? html`<span part="unknown-value" aria-hidden="true">${this.localize('notInCatalog')}</span>`
          : ''}</span
      >
      <button
        part="tag__remove-button tag__remove-button__base tag__remove-button__button"
        type="button"
        ?disabled=${this.effectiveDisabled}
        aria-label=${this.localize('removeWithContext', undefined, { label })}
        @click=${(event: Event) => this.removeTag(value, index, position, event)}
      >
        ${closeIcon()}
      </button>
    </span>`;
  }

  override render(): TemplateResult {
    const options = this.listboxOptions;
    const navigable = this.open || this.activeIndex >= 0 || this.listboxRendered
      ? this.navigableOptions(options)
      : [];
    const active =
      this.activeIndex >= 0 ? navigable[this.activeIndex] : undefined;
    const activeId = active
      ? `${this.listId}-opt-${positionIndex(options).get(active)}`
      : '';
    const selected = this.effectiveSelected;
    const selectedLabel =
      selected.length > 0 ? this.labelFor(selected[0]!) : '';
    const hasValue = selected.length > 0;
    // `loading` covers the whole pending state, not just its committed-value half. With nothing
    // selected `labelFor()` is never reached, so this branch used to fall through to the
    // consumer's own `placeholder` -- forcing them to re-localize, in their own catalog, the exact
    // string this control already owns and renders for a pending committed value. Same key, so
    // both halves are always the same words.
    const emptyDisplayText = this.loading
      ? this.localize('loading')
      : this.placeholder;
    // Single-mode only: a multi-mode unknown value is flagged per chip by renderTag() instead, and
    // this sr-only join text stays a plain readable string for assistive technology.
    const singleValueUnknown =
      hasValue && !this.multiple && this.isUnknownValue(selected[0]!);
    // `0` removes the cap entirely, matching the upstream contract this mirrors.
    // Chips carry their raw `_selected` slot (removal and occurrence lookup) and their visible
    // position (`getTag`'s index, aligned with `value`) separately.
    const entries = this.multiple && hasValue ? this.selectionEntries() : [];
    const shownEntries =
      this.maxOptionsVisible > 0
        ? entries.slice(0, this.maxOptionsVisible)
        : entries;
    const overflow = entries.length - shownEntries.length;
    const showClear = (this.withClear || this.clearable) && hasValue;
    const supporting = formControlSupportingState({
      presence: this.slotPresence, idPrefix: 'select', hint: this.hint,
      errorText: this.errorText, withHint: this.withHint, helpText: this.helpText,
    });
    const hasLabel =
      this.slotPresence.has('label') || (this.label ?? '').length > 0 || this.withLabel;
    // A single navigable option has no popup to expand into -- when opted in via
    // autoCommitSingleOption, the trigger commits it directly on activation (see
    // onTriggerClick/onKeyDown) instead of opening the listbox, so it's exposed as a plain
    // button rather than a combobox with a permanently-closed popup: no aria-haspopup/
    // aria-expanded/aria-controls/aria-activedescendant (all meaningless without a popup that
    // can ever appear) and no chevron. Without the opt-in (the default), this is always
    // `false` and the normal combobox/listbox/chevron trigger renders regardless of option count.
    // The same authored-option test the click and keyboard paths use, so the trigger's role never
    // contradicts what activation does (synthetic unknown rows and the render cap don't count).
    const isSingleOption = Boolean(this.onlyOption);
    const requiredTextId = `${this.triggerId}-required`;
    const describedBy = this.localDescriptionIds = [
      this.required && isSingleOption ? requiredTextId : '',
      this.multiple && hasValue ? this.valueTextId : '',
      supporting.describedBy,
    ]
      .filter(Boolean)
      .join(' ');

    return html`
      <div part="form-control">
        <label
          part="form-control-label"
          for=${this.triggerId}
          ?hidden=${!hasLabel}
        >
          <span part="label">${this.label}<slot name="label"></slot></span>
        </label>
        ${this.required && isSingleOption
          ? html`<span id=${requiredTextId} class="sr-only">${this.localize('fieldRequired')}</span>`
          : nothing}
        <div
          class="control"
          part="combobox form-control-input"
          ?data-clearable=${showClear}
        >
          <button
            id=${this.triggerId}
            part="trigger"
            type="button"
            title=${this.title || nothing}
            role=${isSingleOption ? 'button' : 'combobox'}
            aria-haspopup=${isSingleOption ? nothing : 'listbox'}
            aria-expanded=${isSingleOption
              ? nothing
              : this.open
              ? 'true'
              : 'false'}
            aria-controls=${isSingleOption ? nothing : this.listId}
            aria-activedescendant=${isSingleOption ? nothing : activeId || nothing}
            aria-label=${hostAriaLabel(this) ??
            (hasLabel ? nothing : normalizeLabel(this.placeholder) ?? this.localize('select'))}
            aria-describedby=${describedBy || nothing}
            aria-required=${isSingleOption ? nothing : this.required ? 'true' : 'false'}
            aria-invalid=${supporting.hasError ||
              (!this.barredFromValidation && this.touched && !this.internals.validity.valid)
              ? 'true'
              : 'false'}
            ?disabled=${this.effectiveDisabled}
            ?autofocus=${this.autofocus}
            @click=${this.onTriggerClick}
            @keydown=${this.onKeyDown}
            @focus=${this.onTriggerFocus}
            @blur=${this.onTriggerBlur}
          >
            <span
              part="start"
              aria-hidden="true"
              inert
              ?hidden=${!this.slotPresence.has('start') &&
              !this.slotPresence.has('prefix')}
            >
              <slot name="start"></slot>
              <slot part="prefix" name="prefix"></slot>
            </span>
            <span
              id=${this.valueTextId}
              class=${this.multiple && hasValue
                ? 'trigger-label sr-only'
                : 'trigger-label'}
              part="display-input"
              ?data-placeholder=${!hasValue}
              ?data-unknown-value=${singleValueUnknown}
              >${hasValue && !this.multiple
                ? bdi(selectedLabel)
                : this.multiple && hasValue
                ? this.selectedLabels
                : emptyDisplayText}${singleValueUnknown
                ? html`<span part="unknown-value">${this.localize('notInCatalog')}</span>`
                : ''}</span
            >
            <span
              part="end"
              aria-hidden="true"
              inert
              ?hidden=${!this.slotPresence.has('end') &&
              !this.slotPresence.has('suffix')}
            >
              <slot name="end"></slot>
              <slot part="suffix" name="suffix"></slot>
            </span>
            ${isSingleOption
              ? nothing
              : html`<span part="expand-icon" aria-hidden="true" inert
                  ><slot name="expand-icon">${chevronIcon()}</slot></span
                >`}
          </button>
          ${this.multiple && hasValue
            ? html`<span part="tags"
                >${shownEntries.map(({ value, index }, position) =>
                  this.renderTag(value, index, position)
                )}${overflow > 0
                  ? html`<span
                      part="tag tag-overflow tag__base"
                      aria-hidden="true"
                      ><span part="tag__content" aria-hidden="true"
                        >${this.localize('selectSelectedOverflow', undefined, {
                          n: getNumberFormat(this.effectiveLocale).format(
                            overflow
                          ),
                        })}</span
                      ></span
                    >`
                  : ''}</span
              >`
            : nothing}
          ${showClear
            ? html`<button
                part="clear-button"
                type="button"
                ?disabled=${this.effectiveDisabled}
                aria-label=${this.localize('clear')}
                @click=${(e: Event) => {
                  e.stopPropagation();
                  this.clear(e.currentTarget as HTMLButtonElement);
                }}
              >
                <span aria-hidden="true" inert
                  ><slot name="clear-icon">${closeIcon()}</slot></span
                >
              </button>`
            : ''}
        </div>
        <div
          part="listbox"
          ?hidden=${this.listboxHidden}
          ?data-positioned=${this.listboxPositioned}
          id=${this.listId}
          role="listbox"
          aria-multiselectable=${this.multiple ? 'true' : 'false'}
          @mousedown=${this.onListboxMouseDown}
          @click=${this.onListboxClick}
        >
          <span class="glass-scroll-layer" aria-hidden="true"></span>
          ${this.listboxRendered ? html`${this.renderRows(options, activeId, navigable)}${this.optionWindow.overflow > 0
            ? html`<div part="option-overflow">${this.localize('selectSelectedOverflow', undefined, { n: getNumberFormat(this.effectiveLocale).format(this.optionWindow.overflow) })}</div>` : nothing}` : nothing}
        </div>
        ${renderFormControlHintError({
          ...supporting, idPrefix: 'select', hint: this.hint || this.helpText,
          errorText: this.errorText, helpTextSlot: true,
        })}
      </div>
      <slot
        @slotchange=${this.collectOptions}
        @lr-option-change=${this.onOptionChange}
        hidden
      ></slot>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-select': LyraSelect;
  }
}
