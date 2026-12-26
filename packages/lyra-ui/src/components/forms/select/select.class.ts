export type {} from '../combobox/option.class.js';
import { placedAttribute } from '../../../internal/placed-attribute.js';
import { markVetoGuardWrite } from '../../../internal/veto-write-guard.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { FormControlController, reflectFormName } from '../../../internal/form-control-controller.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { TemplateResult, PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import type { Placement } from '@floating-ui/dom';
import { LyraElement, type LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import type { DeferredOperationHandle } from '../../../internal/anchored-overlay-runtime.js';
import type { PlaceStrategy, PlaceSync } from '../../../internal/positioner.js';
import { PositioningStrategyState, positioningStrategyConverter } from '../../../internal/positioning-strategy.js';
import type {
  LyraPickerDetailValue,
  LyraPickerValue,
} from '../../../internal/picker-value.js';
import { srOnly } from '../../../internal/a11y.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { finiteCount } from '../../../internal/numbers.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { styles } from './select.styles.js';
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
import type { LyraOption } from '../combobox/option.class.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import {
  omittedEmptyStringConverter,
  blankNumberConverter,
} from '../../../internal/converters.js';
import {
  getFormOwner,
  isBarredFromValidation,
  isLiveDisabled,
  setFormOwner,
  type FormOwnerValue,
} from '../../../internal/form-associated.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { isOptionElement as isLyraOptionElement } from '../../../internal/option-selection.js';
import {
  currentValidityValidator,
  type LyraFormValidator,
} from '../form-validator.js';
import { handleSelectTriggerKeyDown, SELECT_PLACEMENT } from './select-overlay.js';
import { renderSelectTemplate } from './select-render.js';
import {
  SELECT_APPEARANCE,
  SELECT_SYNC,
  type LyraSelectTagRenderer,
} from './select-types.js';
import { SelectSelectionController } from './select-selection.js';
import { SelectLifecycleController } from './select-lifecycle.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_selectSelectedOverflow, LYRA_DEFAULT_selectValueMissing } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_loading, LYRA_DEFAULT_notInCatalog, LYRA_DEFAULT_removeWithContext, LYRA_DEFAULT_select, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

installFormControlLabelSupport();

/** Re-exported so a consumer importing only the select subpath can still name the shared
 *  positioning vocabulary `positioningStrategy` uses. */
export type {
  LyraPickerDetailValue,
  LyraPickerValue,
  PlaceStrategy,
  LyraSelectTagRenderer,
};

export interface LyraSelectEventMap<Multiple extends boolean = boolean> {
  'lr-invalid': CustomEvent<null>;
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
  'lr-clear': CustomEvent<null>;
  'lr-input': CustomEvent<
    LyraEventDetailSnapshot<{
      readonly value: LyraPickerDetailValue<Multiple>;
      readonly previousValue: LyraPickerDetailValue<Multiple>;
      readonly data: readonly unknown[];
    }>
  >;
  'lr-change': CustomEvent<
    LyraEventDetailSnapshot<{
      readonly value: LyraPickerDetailValue<Multiple>;
      readonly previousValue: LyraPickerDetailValue<Multiple>;
      readonly data: readonly unknown[];
    }>
  >;
  'lr-change-request': CustomEvent<
    LyraEventDetailSnapshot<{
      readonly value: LyraPickerDetailValue<Multiple>;
      readonly previousValue: LyraPickerDetailValue<Multiple>;
      readonly data: readonly unknown[];
    }>
  >;
  'lr-activate': CustomEvent<{ value: string }>;
  input: InputEvent;
  change: Event;
  blur: FocusEvent;
  focus: FocusEvent;
}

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
 * trigger no matter how many options are enabled — opt in explicitly if a narrowing-to-one option list should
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
 * Programmatic option `selected` writes reconcile parent selection once in the next microtask;
 * each option updates immediately and these writes emit no value-change events.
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
 * @cssprop [--lr-select-font-family=inherit] - Font family of the trigger and listbox options.
 * @cssprop [--lr-select-font-size=var(--lr-form-control-font-size)] - Trigger font size, from the
 *   active `size` tier.
 * @cssprop [--lr-select-option-font-size=inherit] - Option-only font size (defaults to the active tier when `size` is set).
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
    valueInvalid: LYRA_DEFAULT_valueInvalid,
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
  // Shared form-control sizes supply geometry tokens for both tier spellings.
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
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  get labelDisplay(): LyraLabelDisplay { return this._labelDisplay; }
  set labelDisplay(next: LyraLabelDisplay) {
    const normalized = labelDisplayConverter.normalizeReflected(this, 'label-display', next);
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
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  get labelPlacement(): LyraLabelPlacement { return this._labelPlacement; }
  set labelPlacement(next: LyraLabelPlacement) {
    const normalized = labelPlacementConverter.normalizeReflected(this, 'label-placement', next);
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
    this.life.applyOpenState(normalized);
  }
  /** Visual size on the library's one control ladder — shared with `lr-button`/`lr-input`/
   *  `lr-combobox`/`lr-locale-picker`, so same-tier controls line up in a toolbar row. Accepts both
   *  the canonical `'2xs'`–`'xl'` steps and Web Awesome's/Shoelace's `'small'`/`'medium'`/`'large'`
   *  spellings of `s`/`m`/`l`; the two render identically. The listbox uses this tier for its
   *  option rows, including grouped rows. An unsupported value, and a removed attribute, resolve
   *  to `m`.
   * @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize { return this._size; }
  set size(next: LyraSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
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
   * many options are enabled. See the class doc
   * above for the full rationale.
   */
  @property({ type: Boolean, attribute: 'auto-commit-single-option' })
  autoCommitSingleOption = false;

  @state() private activeIndex = -1;
  /** Maximum prefix of popup rows mounted before an overflow notice. Selected and active rows
   * are retained up to an absolute 1,000-row ceiling; excess selections remain committed.
   * Zero mounts only retained rows. Invalid values use 200. Ignored while `virtualize` is set. */
  // numeric-guard-exempt: capOptionRows() in internal/option-selection.ts bounds this value with finiteCount() before row selection.
  @property({ converter: blankNumberConverter(200), attribute: 'max-render' }) maxRender = 200;
  /** Opt-in virtualized option rendering for catalogs larger than 1,000 rows: bypasses the
   *  `max-render` cap for the logical catalog while mounting only the visible scroll window plus
   *  overscan, preserving keyboard navigation, type-ahead, and `aria-setsize`/`aria-posinset`.
   *  @default false */
  @property({ type: Boolean, reflect: true }) virtualize = false;

  @state() private virtualScrollTop = 0;
  @state() private options: LyraOption[] = [];
  private optionsObserved = false;
  @state() private touched = false;
  @state() private listboxHidden = true;
  @state() private listboxRendered = false;
  @placedAttribute('[part="listbox"]', 'data-positioned') private listboxPositioned = false;

  private readonly slotPresence = new SlotPresenceController(this, { namedOnly: true });
  @query('[part="trigger"]') private triggerElement?: HTMLButtonElement;
  @query('slot:not([name])') private optionsSlot?: HTMLSlotElement;

  private internals: ElementInternals;
  private validityController: FormControlController;
  private readonly sel: SelectSelectionController;
  private readonly life: SelectLifecycleController;
  private cleanup?: DeferredOperationHandle;
  /** Consumer-supplied validation message reflected through `custom-error`.
   * @default null */
  declare customError: string | null;
  private _fieldsetDisabled = false;
  private _multiple = false;
  private _disabled = false;
  private _required = false;
  private _name = '';
  private _maxOptionsVisible = 3;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined && this.sel) this.sel.callbackRefreshEpoch++;
    super.requestUpdate(...args);
  }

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

  constructor() {
    super();
    this.validityController = new FormControlController(this, {
      invalid: (init) => this.emit('lr-invalid', null, init),
      interacted: this.markInteracted,
      customError: () => this.validityController.customValidityMessage,
    });
    this.internals = this.validityController.formInternals;
    new GlassScrollLayer(this, '[part="listbox"]', () => this.open);
    const self = this as unknown as LyraSelect<boolean>;
    this.sel = new SelectSelectionController(this, {
      internals: this.internals,
      validityController: this.validityController,
      triggerElement: () => this.triggerElement,
      effectiveLocale: () => this.effectiveLocale,
      options: () => this.options,
      setOptions: (v) => { this.options = v; },
      optionsObserved: () => this.optionsObserved,
      setOptionsObserved: (v) => { this.optionsObserved = v; },
      setTouched: (v) => { this.touched = v; },
      activeIndex: () => this.activeIndex,
      setActiveIndex: (v) => { this.activeIndex = v; },
      setSelection: (next, preferred) => this.setSelection(next, preferred),
      localize: (key) => this.localize(key),
      emitEvent: (name, detail, init) => self.emit(name as keyof LyraSelectEventMap<boolean>, detail as never, init),
    });
    this.life = new SelectLifecycleController(this, {
      internals: this.internals,
      strategy: this.strategy,
      effectiveDirection: () => this.effectiveDirection,
      triggerElement: () => this.triggerElement,
      touched: () => this.touched,
      optionsObserved: () => this.optionsObserved,
      rawOpen: () => this._open,
      setRawOpen: (v) => { this._open = v; },
      setListboxHidden: (v) => { this.listboxHidden = v; },
      setListboxRendered: (v) => { this.listboxRendered = v; },
      listboxPositioned: () => this.listboxPositioned,
      setListboxPositioned: (v) => { this.listboxPositioned = v; },
      virtualScrollTop: () => this.virtualScrollTop,
      setVirtualScrollTop: (v) => { this.virtualScrollTop = v; },
      cleanup: () => this.cleanup,
      setCleanup: (v) => { this.cleanup = v; },
      settleTransition: (event) => this.settleTransition(event),
      seedFirstRenderState: (fn) => this.seedFirstRenderState(fn),
    }, this.sel);
    this.sel.syncFormValue();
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

  override connectedCallback(): void {
    super.connectedCallback();
    this.life.connected();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.life.willUpdate(changed);
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    const slot = this.optionsSlot;
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => {
        const assigned = s.assignedElements({ flatten: true });
        if (assigned.some(isLyraOptionElement)) {
          this.collectOptionsFromSlot(s);
          return;
        }
        if (!this.optionsObserved) {
          this.optionsObserved = true;
          if (this.sel.hasUnresolvedSelection()) this.requestUpdate();
        }
      });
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
    this.sel.syncFormValue();
    this.requestUpdate('name', old);
  }

  /** Whether several options can be selected at once. Flipping it re-shapes `value` (a string
   *  becomes a `string[]`) and the submitted form entry, so it is normally set once declaratively.
   *  @default false */
  get multiple(): boolean {
    return this._multiple;
  }
  set multiple(next: boolean) {
    const old = this._multiple;
    this._multiple = Boolean(next);
    this.toggleAttribute('multiple', this._multiple);
    this.sel.onMultipleChanged();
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
    markVetoGuardWrite(this.sel.selectionWriteGuard);
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.toggleAttribute('disabled', this._disabled);
    this._fieldsetDisabled =
      this.validityController?.fieldsetDisabled(this._fieldsetDisabled) ?? this._fieldsetDisabled;
    if (this._disabled) this.life.forceCloseOpenState();
    this.sel.updateValidity();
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
    this.sel.updateValidity();
    this.requestUpdate('required', old);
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
    return this.sel.publicValue as LyraPickerValue<Multiple>;
  }
  set value(next: LyraPickerValue<Multiple> | null | undefined) {
    this.sel.assignValue(next);
  }

  /** Reset value, matching the mapped native-like select contract. The `default-value` attribute
   * supplies the single-mode string form; property writes may use a string array in `multiple`
   * mode. Changing the default updates the live value only while it is still pristine.
   * `undefined`/`null` clear the default; `''` is a candidate value like any other -- see the
   * `value` setter's doc for the full contract.
   * @default ''
   * @type {string | string[]} */
  get defaultValue(): LyraPickerValue<Multiple> {
    return this.sel.publicDefaultValue as LyraPickerValue<Multiple>;
  }
  set defaultValue(next: LyraPickerValue<Multiple> | null | undefined) {
    this.sel.assignDefaultValue(next);
  }

  /** Live selected option occurrences. Writes commit the referenced live options through the
   * same event-silent path as a `value` assignment; foreign/detached options are ignored and
   * single mode keeps only the first occurrence. Reads return a fresh snapshot, so mutating the
   * returned array never mutates the control's identity bookkeeping.
   * @default [] */
  get selectedOptions(): LyraOption[] {
    return [...this.sel.selectedOptions];
  }
  set selectedOptions(next: LyraOption[]) {
    this.sel.assignSelectedOptions(next);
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
    return this.sel.selectedData;
  }

  /** Effective disabled state: this element's own `disabled` OR an ancestor
   *  `<fieldset disabled>`'s inherited state -- mirrors native `<input>`, whose
   *  own `disabled` IDL property/attribute is never mutated by a fieldset. */
  get effectiveDisabled(): boolean {
    return this.disabled || this._fieldsetDisabled;
  }

  formResetCallback(): void {
    this.sel.formReset();
  }
  formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    this.sel.formStateRestore(state);
  }
  /**
   * Called by the browser when an ancestor `<fieldset disabled>` toggles.
   * Tracked separately from the consumer's own `disabled` (see
   * `effectiveDisabled`) so a consumer's explicit `disabled` survives the
   * fieldset re-enabling instead of being permanently overwritten.
   */
  formDisabledCallback(disabled: boolean): void {
    if (this.validityController?.reflectingDisabled) return;
    markVetoGuardWrite(this.sel.selectionWriteGuard);
    const wasDisabled = this.effectiveDisabled;
    this._fieldsetDisabled = disabled;
    if (wasDisabled === this.effectiveDisabled) return;
    if (disabled) this.life.forceCloseOpenState();
    this.sel.updateValidity();
    this.requestUpdate();
  }
  private markInteracted = (): void => {
    this.touched = true;
    if (this.sel.hasInteracted) return;
    this.sel.hasInteracted = true;
    this.sel.reflectValidityStates();
  };

  checkValidity(): boolean {
    return this.validityController.checkValidity(() => this.sel.updateValidity());
  }
  reportValidity(): boolean {
    return this.validityController.reportValidity(() => {
      this.sel.updateValidity();
      if (!isBarredFromValidation(this, this.internals)) this.markInteracted();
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
    this.validityController.setCustomValidity(message);
    this.sel.reflectValidityStates();
  }

  /** Clears consumer-supplied validity and restores the current required/selection constraint. */
  resetValidity(): void {
    this.setCustomValidity('');
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.life.disconnected();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.life.adopted(() => this.reconnectOpenPopup());
  }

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

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.life.updated(changed);
  }

  private get popupController() { return this.life.popupController; }
  private get typeBuffer() { return this.sel.typeBuffer; }
  private get overlayHandle() { return this.life.overlayHandle; }
  private settleTransition(event: 'lr-after-show' | 'lr-after-hide'): Promise<void> {
    return this.life.settleTransition(event);
  }
  private reconnectOpenPopup(): void { this.life.reconnectOpenPopup(); }
  private removeValueAt(index: number): boolean { return this.sel.removeValueAt(index); }
  private clear(button?: HTMLElement): void { this.sel.clear(button); }
  private setSelection(next: string[], preferred: Array<LyraOption | undefined> = []): void {
    this.sel.setSelection(next, preferred);
  }
  private labelFor(value: string, occurrenceIndex = 0): string { return this.sel.labelFor(value, occurrenceIndex); }
  private typeAhead(char: string): void { this.sel.typeAhead(char); }

  private collectOptions = (e: Event): void => {
    this.collectOptionsFromSlot(e.target as HTMLSlotElement);
  };

  private collectOptionsFromSlot(slot: HTMLSlotElement): void {
    this.sel.applyOptions(slot.assignedElements({ flatten: true }).filter(isLyraOptionElement));
  }

  private onTriggerClick = (): void => {
    if (isLiveDisabled(this)) return;
    if (this.sel.onlyOption) return this.sel.selectOption(this.sel.onlyOption);
    if (this.open) void this.hide();
    else void this.show();
  };

  private onTriggerBlur = (event: FocusEvent): void => {
    if (!isLiveDisabled(this)) {
      this.touched = true;
      this.sel.hasInteracted = true;
      this.sel.reflectValidityStates();
    }
    if (this.open) this.life.restoreFocusOnClose = false;
    void this.hide();
    relayNativeEvent(this, event);
  };

  private onTriggerFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (isLiveDisabled(this)) return;
    handleSelectTriggerKeyDown(e, {
      open: this.open, multiple: this.multiple, virtualize: this.virtualize,
      hasVisibleSelection: this.sel.effectiveSelected.length > 0, activeIndex: this.activeIndex,
      activeOption: this.sel.activeOption, owner: this, listboxOptions: this.sel.listboxOptions,
      onlyOption: this.sel.onlyOption, getNavigable: () => this.sel.navigableOptions(),
      canEscapeClose: !this.overlayHandle?.isActive() || this.overlayHandle.isTopmost(),
      acceptsTypeAhead: (ev) => this.typeBuffer.accepts(ev),
      selectOption: (opt) => this.sel.selectOption(opt), show: () => void this.show(), hide: () => void this.hide(),
      setActiveIndex: (next, nav) => this.sel.setActiveIndex(next, nav),
      setVirtualActive: (rawIndex, opt) => { this.activeIndex = rawIndex; this.sel.activeOption = opt; },
      removeLastSelection: () => { const last = this.sel.selectionEntries().at(-1); if (last) this.removeValueAt(last.index); },
      typeAhead: (key) => this.typeAhead(key),
    });
  };

  private onListboxMouseDown = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onListboxClick = (e: MouseEvent): void => {
    const optionEl = (e.target as HTMLElement).closest('[part="option"]') as HTMLElement | null;
    const index = Number(optionEl?.dataset['index']);
    if (!Number.isInteger(index)) return;
    const option = this.sel.listboxOptions[index];
    if (option) this.sel.selectOption(option);
  };

  override render(): TemplateResult {
    return renderSelectTemplate(this, this.sel, this.life, {
      effectiveLocale: this.effectiveLocale,
      activeIndex: this.activeIndex,
      listboxHidden: this.listboxHidden,
      listboxRendered: this.listboxRendered,
      listboxPositioned: this.listboxPositioned,
      invalidState: !isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid,
      virtualScrollTop: this.virtualScrollTop,
      slotPresence: this.slotPresence,
      labelFor: (value, occurrenceIndex) => this.labelFor(value, occurrenceIndex),
      onClear: (button) => this.clear(button),
      localize: (key, fallback, values) => this.localize(key, fallback, values),
      onTriggerClick: this.onTriggerClick,
      onKeyDown: this.onKeyDown,
      onTriggerFocus: this.onTriggerFocus,
      onTriggerBlur: this.onTriggerBlur,
      onListboxMouseDown: this.onListboxMouseDown,
      onListboxClick: this.onListboxClick,
      onSlotChange: this.collectOptions,
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-select': LyraSelect;
  }
}
