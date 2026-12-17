import { ComboboxOptionCatalog, MAX_RENDER_ROWS, type ComboboxOccurrence } from './combobox-option-catalog.js';
import { renderComboboxRows, renderComboboxTag } from './combobox-options-template.js';
import { ComboboxListbox } from './combobox-listbox.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { observeValidatorAttributes, runFormValidators } from '../../../internal/form-validator-runtime.js';
import { isCatalogOptionAvailable, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { AutocorrectState, installNativeInputModeAliases, setNativeRangeText, nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { FormControlController, reflectFormName } from '../../../internal/form-control-controller.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { acquireNativeControlDescription, type NativeControlDescriptionLease } from '../../../internal/native-control-description.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { sanitizeComboboxOptionHtml } from './combobox-option-html.js';
import {
  LyraElement,
  type LyraEventDetailSnapshot,
} from '../../../internal/lyra-element.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import { hostAriaLabel, nextId, srOnly } from '../../../internal/a11y.js';
import { chevronIcon, closeIcon, spinnerIcon } from '../../../internal/icons.js';
import {
  VALIDITY_ANCHOR,
  type IntrinsicValidityMessage,
} from '../../../internal/anchored-validity.js';
import {
  setCustomState,
  syncValidityStates,
} from '../../../internal/custom-states.js';
import { submitOnEnter } from '../../../internal/submit-on-enter.js';
import { finiteCount, finiteDuration } from '../../../internal/numbers.js';
import { emitPopupEvent } from '../../../internal/popup-controller.js';
import { revealRow } from '../../../internal/reveal-row.js';
import { DebounceController } from '../../../internal/debounce-controller.js';
import { sizes } from '../../../internal/sizes.styles.js';
import type { LyraAppearance, LyraSize, LyraLabelDisplay, LyraLabelPlacement } from '../../../internal/variants.js';
import { styles } from './combobox.styles.js';
import type { LyraOption } from './option.class.js';
import {
  declaredDefaultConverter,
  autocorrectConverter,
  literalSetConverter,
  optionalLiteralSetConverter,
  omittedEmptyStringConverter,
  spellcheckConverter,
  blankNumberConverter,
} from '../../../internal/converters.js';
import type { PlaceStrategy, PlaceSync } from '../../../internal/positioner.js';
import { PositioningStrategyState, positioningStrategyConverter } from '../../../internal/positioning-strategy.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import {
  getFormOwner,
  isBarredFromValidation,
  isLiveDisabled,
  setFormOwner,
  type FormOwnerValue,
} from '../../../internal/form-associated.js';
import { tag } from '../../../internal/prefix.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { renderDataState } from '../../../internal/data-state-renderer.js';
import type {
  LyraPickerDetailValue,
  LyraPickerValue,
} from '../../../internal/picker-value.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import { isOptionElement as isLyraOptionElement } from '../../../internal/option-selection.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-warning.js';
import {
  MAX_SOURCE_ROWS,
  dataSourceResultToRows,
  normalizeSourceResult,
} from './combobox-source-rows.js';
import type {
  OptionFilter,
  LyraComboboxPlacement,
  LyraComboboxCommit,
  LyraComboboxTagRenderer,
  LyraComboboxValidatorResult,
  LyraComboboxObjectValidator,
  ComboboxSourceRow,
  ComboboxSourceResult,
  ComboboxStaleResults,
  ComboboxSource,
  LyraComboboxSelectionDirection,
  ComboboxRequest,
  ComboboxOptions,
  ComboboxDataSource,
  ComboboxFilterDetail,
} from './combobox-types.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_comboboxCreate, LYRA_DEFAULT_comboboxLabel, LYRA_DEFAULT_comboboxLoadError, LYRA_DEFAULT_comboboxOverflow, LYRA_DEFAULT_comboboxRequired, LYRA_DEFAULT_comboboxRichContentUnavailable, LYRA_DEFAULT_comboboxSelectedOverflow } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_notInCatalog, LYRA_DEFAULT_removeWithContext, LYRA_DEFAULT_retry, LYRA_DEFAULT_tableLoadFailed, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  OptionFilter,
  LyraComboboxPlacement,
  LyraComboboxCommit,
  LyraComboboxTagRenderer,
  LyraComboboxValidatorResult,
  LyraComboboxObjectValidatorResult,
  LyraComboboxObjectValidator,
  ComboboxSourceRow,
  ComboboxSourceResult,
  ComboboxStaleResults,
  ComboboxSource,
  LyraComboboxSelectionDirection,
  ComboboxRequest,
  ComboboxOption,
  ComboboxOptions,
  ComboboxDataSource,
  ComboboxFilterDetail,
} from './combobox-types.js';
installFormControlLabelSupport();
const COMBOBOX_COMMIT = literalSetConverter<LyraComboboxCommit>(['value', 'text'], 'value');
const COMBOBOX_SYNC = optionalLiteralSetConverter<PlaceSync>(['width', 'height', 'both']);
const COMBOBOX_PLACEMENT = literalSetConverter<LyraComboboxPlacement>(['top', 'bottom'], 'bottom');

/** The full shared `LyraAppearance` vocabulary, matching `<lr-select>`'s trigger. A value outside
 *  this set -- a typo, or any other unsupported string -- clamps to the documented `'outlined'`
 *  default; see `appearance`'s own doc comment. */
const APPEARANCE = literalSetConverter<LyraAppearance>(
  ['accent', 'filled', 'outlined', 'filled-outlined', 'plain'],
  'outlined'
);
export type LyraComboboxValidator =
  | ((
      value: string | string[],
      input: LyraCombobox
    ) => LyraComboboxValidatorResult)
  | {
      validate(
        value: string | string[],
        input: LyraCombobox
      ): LyraComboboxValidatorResult;
    }
  | LyraComboboxObjectValidator;

/** Let Lit's `useDefault` restore this component's false default on attribute removal. The shared
 * native converter intentionally treats a missing attribute as true for true-default controls. */
const comboboxSpellcheckConverter = {
  ...spellcheckConverter,
  fromAttribute: (value: string | null, type?: unknown): boolean | undefined =>
    value === null
      ? undefined
      : spellcheckConverter.fromAttribute?.(value, type),
};

const STALE_RESULTS = literalSetConverter<ComboboxStaleResults>(['keep', 'loading'], 'keep');

/** One debounced `source()` call, captured when it was armed rather than read back when it fires:
 *  the query text, the generation `token` that decides whether its result is still the current
 *  one, the realm it must run (and abort) in, and the exact `source` function installed at the
 *  time -- a later `source` assignment supersedes it through the token, and must not retroactively
 *  redirect a call the consumer already triggered. */
interface ComboboxSourceRequest {
  readonly query: string;
  readonly token: number;
  /** `Window & typeof globalThis`, not a bare `Window`: the realm is captured so the request can
   *  construct its `AbortController` *in that realm*, and the global constructors live on the
   *  `typeof globalThis` half. A bare `Window` drops them and the `new owner.AbortController()`
   *  below stops compiling (TS2339). */
  readonly owner: Window & typeof globalThis;
  /** `null` for a `server`-mode request, which only announces itself through `lr-options-request`. */
  readonly source: ComboboxSource | null;
}

export type { LyraPickerDetailValue, LyraPickerValue };

export interface LyraComboboxEventMap<Multiple extends boolean = boolean> {
  'lr-invalid': CustomEvent<null>;
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
  'lr-clear': CustomEvent<null>;
  'lr-create': CustomEvent<{ inputValue: string }>;
  'lr-filter': CustomEvent<ComboboxFilterDetail>;
  /** `detail.data` is index-aligned with `detail.value`: `data[i]` is the opaque `data` payload
   *  behind `value[i]` (light-DOM `<lr-option data>` or an async source row's own `data`), by
   *  reference and never deep-cloned, or `undefined` for a value resolving to no live row/option. */
  'lr-input': CustomEvent<
    LyraEventDetailSnapshot<{
      readonly value: LyraPickerDetailValue<Multiple>;
      readonly previousValue: LyraPickerDetailValue<Multiple>;
      readonly data: readonly unknown[];
    }>
  >;
  /** Same detail as `lr-input`. */
  'lr-change': CustomEvent<
    LyraEventDetailSnapshot<{
      readonly value: LyraPickerDetailValue<Multiple>;
      readonly previousValue: LyraPickerDetailValue<Multiple>;
      readonly data: readonly unknown[];
    }>
  >;
  'lr-change-request': LyraComboboxEventMap<Multiple>['lr-change'];
  'lr-select': CustomEvent<Readonly<{ value: string; row: ComboboxSourceRow; data: unknown }>>;
  'lr-activate': CustomEvent<{ value: string }>;
  'lr-source-error': CustomEvent<{ error: unknown; query: string }>;
  /** A `source` call is about to be made; `signal` aborts when the request is superseded. */
  'lr-options-request': CustomEvent<{ query: string; signal: AbortSignal }>;
  /** A `source` call rejected; same moment as `lr-source-error`, in the upstream detail shape. */
  'lr-options-error': CustomEvent<{ error: unknown; request: { query: string } }>;
  'lr-retry-request': CustomEvent<null>;
  input: Event;
  change: Event;
  blur: FocusEvent;
  focus: FocusEvent;
}
/**
 * Stable per-event aliases, so a host can name one event's type without restating the detail
 * schema (or re-deriving it from `LyraComboboxEventMap`). Each narrows with the same `Multiple`
 * parameter the component does: `LyraComboboxChangeEvent<false>`'s `detail.value` is a `string`.
 * `LyraComboboxInputEvent` names the native `input` event; typed selection details are
 * available through `LyraComboboxEventMap['lr-input']`.
 */
export type LyraComboboxChangeEvent<Multiple extends boolean = boolean> =
  LyraComboboxEventMap<Multiple>['lr-change'];
export type LyraComboboxInputEvent<Multiple extends boolean = boolean> =
  LyraComboboxEventMap<Multiple>['input'];
export type LyraComboboxSourceErrorEvent =
  LyraComboboxEventMap['lr-source-error'];

/**
 * `<lr-combobox>` — a filterable single/multi select that combines a text
 * input with a listbox. Mirrors the core `<wa-combobox>` API under `lr-`.
 *
 * Programmatic option `selected` writes update the option immediately and reconcile parent
 * selection once in the next microtask, without emitting parent value-change events.
 *
 * Options are `<lr-option value>` children. Emits native-style `change`/`input`
 * (like Web Awesome) plus `lr-show`/`lr-hide`/`lr-clear`.
 * Enter commits the highlighted option while the listbox has one; with nothing highlighted it
 * performs the implicit form submission a native text field would (see
 * `internal/submit-on-enter.ts` — the internal input is in a shadow root and has no form owner, so
 * the platform can never do it here).
 * Standard size tiers share their outer control height with sibling Lyra controls; the decorative
 * expand icon scales inside that allocation without creating an independent action target.
 * If local options or async rows change while a row is keyboard-active, the active descendant
 * clamps to the nearest enabled survivor and clears when none remain.
 * An async `source` failure renders as a disabled listbox row, not a shadow-root live region; each
 * current post-mount rejection appends the localized `comboboxLoadError` message to the shared
 * light-DOM assertive announcement sink. Raw caught error text is never exposed to users.
 * An async row (from `source` or `dataSource`) may carry `html`, rich markup rendered in place of
 * its label text as the `option-html` part. The markup always passes through the optional
 * `dompurify` peer, then a passive-content pass that removes interactive elements, network and
 * styling attributes and custom elements; a superseded result is never applied. The row keeps its
 * text `label` as its accessible name, filter text and committed text, and the rich content is
 * `aria-hidden`. While the peer loads, every row shows its plain label. When the peer is missing,
 * unusable or throws, rows stay on their plain labels (never raw markup), the listbox shows the
 * localized `comboboxRichContentUnavailable` note as `option-html-fallback`, and the same message
 * is announced once through the shared polite announcement sink.
 * The floating listbox is a nonmodal shared-overlay-manager entry. Visual stack order, Escape,
 * outside-pointer dismissal, and focus handoff are therefore owned by only the newest Lyra
 * overlay, including when another popup such as `lr-color-picker` remains open underneath it.
 * The editable combobox input exposes explicit stateful `aria-invalid`: visible error chrome wins
 * immediately, while intrinsic/custom invalidity is exposed only after interaction.
 *
 * Host `aria-describedby` targets (or, where the browser reflects ARIA element references, host
 * `ariaDescribedByElements`) supplement internal hint/error guidance on the semantic control,
 * including live target replacement and document adoption. Removing label, hint, or
 * error attributes safely omits their content while retaining native null property readback.
 * Mounted option `selected` writes immediately update the live value and submission silently;
 * reset defaults stay independent, and later default changes preserve a dirty selection.
 *
 * Composing keys stay with text editing. Options with `disabled`, `aria-disabled="true"`, `hidden`
 * or inherited or explicit inertness are unavailable through popup rows.
 * Single mode exposes one selected occurrence while retaining backing multiple-selection history.
 * In multiple mode, activating a suggestion toggles its value across equal-valued rows.
 *
 * Assigning `undefined` or `null` to `value` clears the selection. In single mode an empty
 * string selects a matching local option or async row when available and otherwise leaves the
 * control blank. A nonempty unmatched key still commits and shows a localized
 * `[part='unknown-value']` badge. The badge is suppressed until an async `source` has settled
 * for this element, or while the public `loading` property is set (for a consumer mounting
 * `<lr-option>` children asynchronously itself, with no `source` involved), and never shown for an
 * `allowCustomValue` commit, which is a sanctioned unmatched value, not a stale one. Over that same
 * unresolved window the raw value itself is withheld too -- the trigger (and any `multiple`-mode
 * tag for the same value) shows the `loadingText` placeholder instead of the raw string, since it
 * is not yet knowable whether the value is even unmatched.
 * With local options and no loading state, an unobserved slot (including SSR) renders the raw
 * committed value without an unknown badge, synthetic option or custom unknown label. The first
 * browser slot observation enables ordinary matched/unmatched presentation, even for an empty slot.
 *
 * @customElement lr-combobox
 * @slot - `<lr-option>` elements.
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot help-text - Additional supporting text alongside the hint.
 * @slot error - Custom error content.
 * @slot start - Adornment at the inline-start of the trigger row, before the selected-value tags
 *   and the filter input. Slotted content is decorative chrome, not an option: `collectOptions()`
 *   only ever collects `<lr-option>` elements from the default slot.
 * @slot end - Adornment after the filter input and the built-in clear action, and before the
 *   expand icon — so consumer content never sits outboard of the dropdown chevron.
 * @slot clear-icon - Replaces the clear button's built-in icon.
 * @slot expand-icon - Replaces the dropdown indicator's built-in icon.
 * @slot empty - Replaces the status row shown while no option is available and nothing has been
 *   typed. Falls back to `empty-text`, else the localized `noMatches` copy.
 * @slot no-results - Replaces the status row shown while the typed query matches nothing. Falls
 *   back to `empty-text`, else the localized `noMatches` copy.
 * @slot loading - Replaces the status row shown while options are loading. Falls back to
 *   `loading-text`, else the localized `loading` copy.
 * @event {Event} input - Bubbling, composed, non-cancelable native input notification for filter
 * edits or selection changes.
 * @event {Event} change - Bubbling, composed, non-cancelable native notification that the user
 * committed a selection change.
 * @event lr-input - Selection changed; detail is `{ value, previousValue, data }`. Values narrow
 * with `multiple`; `data` is index-aligned with `value`, retaining each caller payload by identity.
 * @event lr-change-request - Cancelable selection proposal with `{ value, previousValue, data }`. Veto it or write the controlled value to handle the change.
 * @event lr-change - Selection committed, with the same detail as `lr-input`. Programmatic
 * writes and filter edits do not emit selection events.
 * @event lr-select - A clear-on-select row action was accepted. Detail contains the row value, row, and its data.
 * @event lr-activate - Fired on every activation of an available listbox row -- a click, or
 *   Enter on the active row -- whether or not the selection actually moved. `detail: { value }`
 *   carries the activated option's own value, always a single string even in `multiple` mode.
 *   Bubbling and composed, so a host outside the shadow tree receives it. Not cancelable: it is a
 *   notification that the user picked a row, not a veto point, and nothing in this component
 *   branches on it. In single-select mode, re-picking the already-selected row is the case
 *   `change`/`lr-change` deliberately stay silent for -- "re-run that filter" is a real intent --
 *   and it is otherwise unobservable, because the rows live in this shadow root, so a retargeted
 *   `click` names no option and a keyboard commit produces no click at all. When an activation does
 *   move the selection, `input`/`change`/`lr-change` are emitted first. Not fired for typing, for a
 *   committed custom value that matches no row, for the clear button, or for a programmatic `value`
 *   assignment.
 * @event lr-source-error - An async `source` call rejected. `detail: { error, query }` carries the
 *   raw rejection, so a host can log or report it (the rendered copy stays localized and never
 *   shows it), plus the exact query string that call was made with -- the rejected call's own
 *   query, not necessarily `this.query`/`inputValue`, which may have moved on (or been cleared by
 *   closing the listbox) by the time the rejection settles. Not cancelable — the failure has
 *   already happened and the error row is already what rendered, so there is nothing to veto.
 * @event lr-options-request - A `source`/`dataSource` call is about to be made, or a `server`-mode
 *   request starts, once per call and after the
 *   debounce. `detail: { query, signal }`; `signal` is the same `AbortSignal` the source receives and
 *   aborts when a newer request supersedes this one, when `source` is reassigned, or when the control
 *   is disconnected or adopted. Not cancelable. Emitted only while the call is still current.
 * @event lr-options-error - An async `source` call rejected; fires with `lr-source-error`.
 *   `detail: { error, request: { query } }`. Not cancelable.
 * @event lr-retry-request - Cancelable retry proposal before the default retry action. `detail: null`.
 *   The failed-load state's `[part='retry-button']` was activated. Cancelable —
 *   the built-in action calls `refresh()`, and `preventDefault()` leaves the failure on screen for
 *   a host that owns its own retry timing.
 * @method reload - `reload(): void` -- alias of `refresh()`, which in `server` mode also
 *   announces a fresh `lr-options-request`.
 * @method refresh - `refresh(): void` — re-runs the current `source` query without changing the
 *   source's identity, its debounce controller, or its delay. Queues for the next open when the
 *   listbox is closed; does not call a source while the query is below `minQueryLength`, and
 *   does nothing without a `source` or `server` mode.
 * @slot source-error - Replaces the built-in failed-`source` state, retry control included. Named
 *   apart from the form-control `error` slot deliberately: they are different failures and a
 *   control has to be able to show both.
 * @event lr-show - The listbox is about to open, however `open` became true. Cancelable —
 *   `preventDefault()` leaves it closed and the reflected attribute untouched.
 * @event lr-after-show - The listbox finished opening and its transition settled.
 * @event lr-hide - The listbox is about to close, however `open` became false. Conditionally
 *   cancelable: connected transitions can be vetoed on the same terms as `lr-show`; an
 *   already-removed element closing on disconnect, a failed positioning runtime, or an enforced
 *   minimum-query close cannot honour a veto. Vetoing an ordinary connected dismissal preserves the live filter query, active
 *   option, and async rows exactly.
 * @event lr-after-hide - The listbox finished closing and its transition settled.
 * @event lr-clear - The value was cleared.
 * @event {CustomEvent<{ inputValue: string }>} lr-create - Cancelable request to create a
 *   nonmatching input value. Prevent the event to supply a normalized option/value yourself.
 * @event {CustomEvent<ComboboxFilterDetail>} lr-filter - The in-progress filter text changed
 * through user input. `detail.value` is the live filter string, which is not the same thing as the
 * host's `value` (the committed selection). User-input only: typing and the clear button announce
 * it. Programmatic edits, including `setRangeText()`, are silent. `setRangeText()` preserves
 * the replaced filter text and synchronizes its query/options without changing selected value.
 * Picking a row, resetting the form, and ordinary dismissal also update the filter silently.
 * A minimum-query close instead preserves the typed filter.
 * @event {FocusEvent} blur - Re-dispatched from the internal native input as a bubbling, composed,
 * non-cancelable event.
 * @event {FocusEvent} focus - Re-dispatched from the internal native input as a bubbling, composed,
 * non-cancelable event.
 * @event lr-invalid - The combobox failed a validity check. Cancelable: calling
 * `preventDefault()` also cancels the native `invalid` event behind it, suppressing the
 * browser's own validation bubble so an app can present the failure its own way.
 * @csspart form-control - The outer wrapper around label, combobox, listbox, error and hint.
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
 * @csspart label - Compatibility wrapper around the visible label content.
 * @csspart form-control-input - Compatibility wrapper around the editable control.
 * @csspart combobox - The input container (positioning anchor).
 * @csspart combobox-input - The text input.
 * @csspart start - Wrapper around the `start` adornment slot; `hidden` while nothing is slotted.
 * @csspart end - Wrapper around the `end` adornment slot; `hidden` while nothing is slotted.
 * @csspart listbox - The managed nonmodal options popover; its stack depth comes from
 *   `--lr-overlay-stack-index` with `--lr-layer-dropdown` as the standalone fallback.
 * @csspart group-label - The heading of an option group (rows sharing a `group`), named as on
 *   `lr-select` and `lr-emoji-picker` so one rule can style every grouped list.
 * @csspart option - An option row.
 * @csspart option-dot - An option row's leading status dot (when `dot-color` is set).
 * @csspart option-start - An option row's leading adornment, cloned from the source
 *   `<lr-option>`'s `start`/`prefix` slot (or an async row's `start`). Inert and aria-hidden.
 * @csspart option-end - An option row's trailing adornment, cloned from the source
 *   `<lr-option>`'s `end`/`suffix` slot (or an async row's `end`). Inert and aria-hidden.
 * @csspart option-icon - An async option row's optional decorative leading visual. Its rendered
 *   subtree remains visible but is inert and hidden from assistive technology.
 * @csspart option-label - An option row's label/sub wrapper.
 * @csspart option-sub - An option row's secondary line (when `sub` is set).
 * @csspart option-badge - An async option row's optional trailing metadata badge, and the
 *   localized "not in catalog" badge on a synthetic unmatched-value row (`with-unknown-option`).
 * @csspart option-overflow - The "+N more" indicator shown when rows are capped by `maxRender`.
 * @csspart option-html - The sanitized rich content of an async row carrying `html`; hidden from
 *   assistive technology, which reads the row's text `label` instead.
 * @csspart option-html-fallback - The localized note shown when rows carry `html` but the optional
 *   `dompurify` peer is missing or failed, so they fall back to their plain labels.
 * @csspart unknown-value - Badge shown next to the closed single-select input, or a `multiple`-mode
 *   tag, when the committed value matches no current option/row (see `isUnknownValue()`).
 * @csspart tags - The multi-select tag container.
 * @csspart tag - An individual selected tag. The "+N" overflow indicator carries both `tag` and
 *   `tag-overflow`, so `::part(tag)` styles every chip and `::part(tag-overflow)` only that one --
 *   mirrors `<lr-select>`'s identical two-part overflow chip.
 * @csspart tag-label - The ellipsis-safe selected-tag label.
 * @csspart tag__content - Compatibility wrapper around a selected tag's visible content.
 * @csspart tag__remove-button - A tag's remove button.
 * @csspart tag__remove-button__base - Compatibility wrapper inside a tag's remove button.
 * @csspart tag__remove-button__button - Web Awesome-named alias on the same remove button.
 * @csspart tag-overflow - The "+N" indicator standing in for the selections past
 *   `max-options-visible`.
 * @csspart clear-button - The clear button.
 * @csspart expand-icon - The dropdown indicator.
 * @csspart error - Ordinary form-validation text referenced by the internal input; it is not a
 *   live region, avoiding a second announcement alongside native validation/focus feedback.
 * @csspart status - The status row shown in place of options; it also carries `empty`,
 *   `no-results` or `loading` naming which state it reports.
 * @csspart empty - The status row shown while no option is available and nothing is typed.
 * @csspart no-results - The status row shown while the typed query matches nothing.
 * @csspart loading - The status row shown while options are loading.
 * @csspart spinner - The decorative in-field spinner shown while options load and the listbox is
 *   not showing its own loading row.
 * @csspart source-error-row - The listbox row holding the failed-`source` state.
 * @csspart source-error - The shared failed-load state itself, with `source-error-base`,
 *   `source-error-icon`, `source-error-heading`, `source-error-description` and
 *   `source-error-actions` forwarded from the composed `<lr-empty>`.
 * @csspart retry-button - The retry control inside the failed-load state.
 * @csspart hint - The hint message.
 * @csspart form-control-help-text - Alias for the hint container.
 * @cssprop --lr-form-control-padding-block - Size-tier block padding used by the default input container padding.
 * @cssprop --lr-combobox-trigger-padding - Padding inside the input container.
 * @cssprop [--lr-combobox-color=inherit] - Trigger text color. Defaults to the inherited text
 *   color, and to `--lr-color-on-brand` under `appearance="accent"`.
 * @cssprop [--lr-combobox-trigger-min-height=var(--lr-form-control-height)] - Minimum
 *   input-container block size. Reads the shared form-control height ladder, so retuning
 *   `--lr-theme-form-control-height-*` moves this control and every sibling field together.
 * @cssprop --lr-combobox-trigger-height - Exact input-container height. Unset by default, which
 *   leaves `--lr-combobox-trigger-min-height` as a floor only; set it to a length to both floor and
 *   cap the row (e.g. to pixel-match `<lr-input>`/`<lr-select>` in the same toolbar). Because it is
 *   never declared by the component itself, it can be set from an ancestor or an outer-tree rule as
 *   well as inline on the element. Intended for a single-row combobox: in `multiple` mode a tag row
 *   long enough to wrap overflows the pinned box visibly (nothing is clipped or made unreachable),
 *   so leave it unset there.
 * @cssprop [--lr-combobox-font-size=var(--lr-form-control-font-size)] - Input text size, from the
 *   shared form-control size ladder.
 * @cssprop --lr-combobox-tag-padding - Selected-tag padding.
 * @cssprop --lr-combobox-tag-font-size - Selected-tag text size.
 * @cssprop [--lr-combobox-tag-bg=var(--lr-color-brand-quiet)] - Selected-tag background. Scoped
 *   independently of every other use of the shared `--lr-color-brand-quiet` token in this file.
 * @cssprop [--lr-combobox-tag-color=var(--lr-color-text)] - Selected-tag text color.
 * @cssprop [--lr-combobox-tag-radius=var(--lr-radius)] - Selected-tag corner radius.
 * @cssprop [--lr-combobox-unknown-value-border-style=dashed] - Border style of a `multiple`-mode
 *   tag whose committed value matches no current option/row.
 * @cssprop [--lr-combobox-unknown-value-border-color=var(--lr-color-border)] - Border color of the
 *   same unknown-value tag.
 * @cssprop --lr-combobox-expand-size - Decorative expand-icon box size, scaled by `size`.
 * @cssprop [--lr-combobox-gap=var(--lr-space-xs)] - Gap between the start/end adornments, tags,
 *   and filter input inside the trigger row. Unlike the size knobs above it does not vary by
 *   `size` tier. Override it to retune without a `::part(combobox)` rule.
 * @cssprop [--lr-combobox-radius=var(--lr-form-control-radius)] - Corner radius of the trigger row
 *   (`[part='combobox']`). Defaults to the shared form-control radius, which the `2xs`/`xs`
 *   tiers tighten; the `pill` attribute swaps it for `--lr-radius-pill`.
 * @cssprop [--lr-combobox-option-active-bg=var(--lr-color-brand-quiet)] - Background of a hovered
 *   or keyboard-active option row.
 * @cssprop [--lr-combobox-option-selected-bg=transparent] - Background of the currently-selected
 *   option row. Not declared on `:host`; retheme without hijacking `--lr-color-brand`.
 * @cssprop [--lr-combobox-option-selected-border-color=var(--lr-color-brand)] - Border color of the
 *   selected option row.
 * @cssprop [--lr-combobox-option-selected-color=var(--lr-color-brand)] - Text color of the
 *   selected option row.
 * @cssprop [--lr-combobox-option-selected-font-weight=var(--lr-font-weight-semibold)] - Font
 *   weight of the selected option row.
 * @cssprop [--lr-combobox-option-badge-bg=var(--lr-color-brand-quiet)] - Background of the
 *   `[part='option-badge']` trailing metadata badge, and the "not in catalog" badge on a
 *   synthetic unmatched-value row (`with-unknown-option`).
 * @cssprop [--tag-max-size=var(--lr-size-12rem)] - Maximum inline size of a built-in selected tag.
 * @cssprop [--show-duration=var(--lr-transition-fast)] - Listbox enter-transition duration.
 * @cssprop [--hide-duration=var(--lr-transition-fast)] - Listbox exit-transition duration.
 * @cssprop [--lr-combobox-fill=var(--lr-color-surface)] - Resting background of the trigger row.
 * The `filled`/`filled-outlined` treatments default it to `--lr-color-surface-raised`; a value set
 * here wins over every treatment.
 * @cssprop [--lr-combobox-border-color=var(--lr-color-border)] - Resting border color of the
 * trigger row, `transparent` by default on the `filled` treatment.
 * @cssprop [--lr-combobox-open-border-color=var(--lr-color-brand)] - Border color of the trigger
 * row while it holds focus — the state the listbox opens in. Bound to `:focus-within` rather than to
 * `open`, so it paints on a focused row whose listbox is closed too; the name is symmetric with
 * `lr-select`'s `--lr-select-open-border-color`, which is gated on `open` itself.
 * @cssprop [--lr-form-control-focus-shadow=none] - The shared field focus halo, painted as a
 * `box-shadow` while this control is focused. One name for every field-shaped control in the
 * library, so a halo is configured once rather than per component. Additive: the focus outline and
 * border cue are the accessibility answer to focus and are never replaced by it.
 * @cssprop [--lr-form-control-transition=none] - Opt-in `transition` for this field's border and halo (for
 * example `border-color 150ms, box-shadow 150ms`). Unset, nothing animates; reduced motion always disables it.
 * @cssprop [--lr-form-control-required-content=' *'] - The required marker appended to
 * `form-control-label` while `required` is set. Set it to `''` to suppress the marker, or to any
 * other quoted string (`' (required)'`, a localized word) to replace it.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required-marker color,
 * themeable independently of error text and invalid borders.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * required marker.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 * on the listbox popup. This is the public arm the popup never had: retinting it no longer means
 * retinting the page surface every card and input reads.
 * @cssprop [--lr-overlay-border=var(--lr-color-border)] - Shared floating-surface edge colour, on
 * the listbox popup. Unlike a floating panel's decorative edge, it defaults to
 * the control tier: this popup belongs to the control it opens from.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, on the
 * listbox popup.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored listbox
 * popup.
 * @cssstate blank - Matches while no value is selected.
 * @cssstate disabled - Matches while disabled directly or by an ancestor fieldset.
 * @cssstate loading - Matches while options are loading: `loading` is set or a `source` or
 *   `dataSource` request is in flight.
 * @cssstate showing-loading-row - Matches while the open listbox shows its loading row, which is
 *   when the in-field spinner is hidden.
 * @cssstate required - Matches while `required` is set, so a consumer can mark the field without
 *   duplicating that flag in their own markup.
 * @cssstate optional - Matches while `required` is not set (the complement of `required`).
 * @cssstate valid - Matches while the control satisfies its constraints.
 * @cssstate invalid - Matches while it does not — including a pristine required-and-empty
 *   combobox, exactly like native `:invalid`.
 * @cssstate user-valid - `valid`, but only after the user has interacted: blurred the filter
 *   input, committed a selection, `reportValidity()`, or a submission attempt. Not after a
 *   silent `checkValidity()` alone.
 * @cssstate user-invalid - `invalid`, but only after that same interaction — a required combobox
 *   nobody has touched yet is invalid without being styled as an error.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for
 *   {@link positioningStrategy}, read from computed style when the listbox is positioned. Set it
 *   once on `:root`, a theme, or one clipping ancestor to change every unset combobox beneath it
 *   instead of authoring `positioning-strategy` on each instance; an explicit value on the
 *   instance always wins over it.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width honored by the
 *   scrolling `listbox`; set on `:root` or any ancestor to retune every internal scroll container.
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level scrollbar gutter honored by the
 *   scrolling `listbox`; see `--lr-theme-scrollbar-width`.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then
 *   track) honored by the scrolling `listbox`; see `--lr-theme-scrollbar-width`.
 * @status stable
 * @since 4.0.0
 */
export class LyraCombobox<
  Multiple extends boolean = boolean,
> extends LyraFormControlElement<LyraComboboxEventMap<Multiple>> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    comboboxCreate: LYRA_DEFAULT_comboboxCreate,
    comboboxLabel: LYRA_DEFAULT_comboboxLabel,
    comboboxLoadError: LYRA_DEFAULT_comboboxLoadError,
    comboboxOverflow: LYRA_DEFAULT_comboboxOverflow,
    comboboxRequired: LYRA_DEFAULT_comboboxRequired,
    comboboxRichContentUnavailable: LYRA_DEFAULT_comboboxRichContentUnavailable,
    comboboxSelectedOverflow: LYRA_DEFAULT_comboboxSelectedOverflow,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    noMatches: LYRA_DEFAULT_noMatches,
    notInCatalog: LYRA_DEFAULT_notInCatalog,
    removeWithContext: LYRA_DEFAULT_removeWithContext,
    retry: LYRA_DEFAULT_retry,
    tableLoadFailed: LYRA_DEFAULT_tableLoadFailed,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-select': Object.freeze(['row', 'data']),
  });
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-select',
    'lr-input',
    'lr-change',
    'lr-change-request',
  ]);
  /** `data` carries opaque per-row caller payload -- preserve each item's identity through the
   *  frozen event envelope instead of recursively cloning unknown data, the same policy
   *  `<lr-prompt-queue>`'s `lr-queue-change` detail uses for its own `items`. */
  protected static override readonly identityEventDetailCollectionItems = Object.freeze({
    'lr-input': Object.freeze(['data']),
    'lr-change': Object.freeze(['data']),
    'lr-change-request': Object.freeze(['data']),
  });

  static formAssociated = true;
  static override styles = [LyraElement.styles, sizes, styles, srOnly];

  static override properties = {
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
    multiple: { type: Boolean, reflect: true, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    required: { type: Boolean, reflect: true, noAccessor: true },
    readonly: { type: Boolean, reflect: true, noAccessor: true },
    value: { noAccessor: true },
    defaultValue: { attribute: 'default-value', noAccessor: true },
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
    maxRender: { converter: blankNumberConverter(200), attribute: 'max-render', noAccessor: true },
    sourceDelay: { converter: blankNumberConverter(200), attribute: 'source-delay', noAccessor: true },
    // numeric-guard-exempt: alias that reads and writes sourceDelay, whose setter guards the value.
    filterDebounce: { converter: blankNumberConverter(200), attribute: 'filter-debounce', noAccessor: true },
    minQueryLength: { converter: blankNumberConverter(0), attribute: 'min-query-length', noAccessor: true },
  };

  /** Placeholder shown in the filter input while empty; hidden once a single-select value is chosen. */
  @property() placeholder = '';
  @property() label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   */
  @property({ attribute: 'label-display', reflect: true, converter: declaredDefaultConverter<LyraLabelDisplay>('visible') })
  labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, converter: declaredDefaultConverter<LyraLabelPlacement>('top') })
  labelPlacement: LyraLabelPlacement = 'top';
  @property() hint = '';
  /** Supporting text used when the hint property is empty. */
  @property({ attribute: 'help-text' }) helpText = '';
  @property({ attribute: 'error-text' }) errorText = '';
  /** Whether the listbox is open. Disabled, readonly, or below-minimum queries reject direct
   * reopen attempts, including a synchronous fieldset cascade. */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const old = this._open;
    this._open = Boolean(next) && !this.readonly && !isLiveDisabled(this) && this.#meetsMinimumQuery(this.query);
    if (this._open === old) {
      if (next && !this._open && this.hasAttribute('open'))
        this.removeAttribute('open');
      return;
    }
    this.requestUpdate('open', old);
  }
  /** Allows a nonmatching query to be created as a new option through the cancelable `lr-create`
   * veto point. The default action appends and selects an `<lr-option>`. */
  @property({ type: Boolean, attribute: 'allow-create' }) allowCreate = false;
  /** Treats single-select row picks as actions. Reports the pick and clears the query and selection.
   * Free-text commits and multiple selection keep their usual behavior. */
  @property({ type: Boolean, attribute: 'clear-on-select' }) clearOnSelect = false;
  /** Lets a single-select combobox commit arbitrary text without adding an option. */
  @property({ type: Boolean, attribute: 'allow-custom-value' })
  allowCustomValue = false;
  /**
   * What a single-select pick commits. `'value'` (the default) commits the picked option's
   * `value`. `'text'` turns the control into a free-text field with suggestions: a pick writes the
   * option's label into `value` (so the form value is the text) and reports the option's `data` in
   * the `lr-change` detail, typed text is committed on Enter or when focus leaves, and the text is
   * kept after blur and is editable in place when the list reopens. `'text'` already accepts any
   * text, so it needs no `allow-custom-value`. An empty-string `value` is no value in this mode.
   * Ignored while `multiple` is set. Unsupported values normalize to `'value'`.
   * @default 'value'
   */
  @property({ converter: COMBOBOX_COMMIT, reflect: true })
  get commit(): LyraComboboxCommit {
    return this._commit;
  }
  set commit(next: LyraComboboxCommit) {
    const normalized = COMBOBOX_COMMIT.normalizeReflected(this, 'commit', next);
    const old = this._commit;
    if (old === normalized) return;
    this._commit = normalized;
    if (this.catalog.commitsText && this.catalog.requested.includes('')) this.catalog.setValue([], false);
    this.requestUpdate('commit', old);
  }
  private _commit: LyraComboboxCommit = 'value';
  /**
   * Appends every committed value that no option or async row claims to the end of the listbox as
   * a synthetic, re-selectable row badged with the localized `notInCatalog` text -- the policy
   * `<lr-model-select>` already ships.
   *
   * Off by default, because it adds a row to a listbox that has always rendered only real options.
   * Turn it on wherever a stored value can outlive its catalog entry: without it, the out-of-list
   * value is visible on the trigger but absent from the listbox, so a user who opens the listbox
   * has no way back to the value they arrived with.
   * @default false
   */
  @property({ type: Boolean, attribute: 'with-unknown-option', reflect: true })
  withUnknownOption = false;
  /**
   * Renders the label for a committed value that matches no option or row.
   *
   * The existing tag/option renderers cannot serve this case: they are handed a matched option,
   * which by definition does not exist here, so the raw value string was the only thing left to
   * render. This hook applies everywhere that value's label appears -- the trigger, a `multiple`
   * tag, and the synthetic listbox row -- and is used only while the value is genuinely unmatched,
   * so it can never override a real option's own label. A blank return falls back to the raw
   * value, exactly as no hook at all would, and so does a non-string return or a throw. Caller-supplied text: it is not localized here. Not
   * consulted while an async `source` fetch has never yet resolved for this element, or while
   * `loading` is `true` -- the value is not yet known to be unmatched at all, so `loadingText`
   * renders instead (see `isUnknownValue()`).
   */
  @property({ attribute: false }) getUnknownLabel?: (value: string) => string;
  /**
   * Whether a committed value's real label may still be pending -- e.g. the `<lr-option>` catalog
   * behind it is still being fetched/mounted asynchronously (with no `source` involved) and simply
   * hasn't arrived yet. Mirrors `<lr-select>`'s own `loading` property. While `true`, a committed
   * value that currently matches no option/row (the same condition `isUnknownValue()` tests)
   * renders the localized `loadingText` placeholder in the trigger label or the relevant `multiple`
   * tag instead of the raw value, and is not flagged with the dashed/italic
   * `notInCatalog`/`[part='unknown-value']` badge a genuinely unmatched value gets -- "not yet
   * resolved" is a different state from "known to be missing". The open listbox shows the same
   * loading row a `source` fetch in flight shows. Independent of `source`'s own async lifecycle:
   * either condition alone is enough to suppress the unknown-value presentation. Never mutates
   * `value`/`selectedOptions` itself, and does not itself disable the trigger. Reflected so
   * `:host([loading])` is available as a styling hook.
   * @default false
   */
  @property({ type: Boolean, reflect: true }) loading = false;

  private _appearance: LyraAppearance = 'outlined';
  /**
   * Visual treatment shared with other Lyra form controls -- the full five-value `LyraAppearance`
   * vocabulary, matching `<lr-select>`'s trigger (its nearest sibling, sharing `<lr-option>`
   * children). A raw attribute/property write outside this set, including a typo, clamps to the
   * `'outlined'` default rather than silently rendering unstyled.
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
  /** Preferred vertical side for the floating listbox. An unsupported attribute value, or removing
   * the attribute, restores `bottom`; any value other than `top` places it below. */
  @property({ reflect: true, converter: COMBOBOX_PLACEMENT })
  placement: LyraComboboxPlacement = 'bottom';
  /**
   * Copies the trigger's width, height, or both onto the listbox -- the same property
   * `<lr-dropdown>`/`<lr-popup>` spell. Unset (the default), the listbox sizes to its own content,
   * clamped between `--lr-size-12rem` and `--lr-size-28rem`. Set `sync="width"`
   * so a full-width trigger with short option labels gets a listbox that aligns to its own edges
   * instead of floating narrower in the middle -- the width clamp described above no longer
   * applies while this is set, since the anchor's own width is now the intentional bound. Changes
   * apply live while the listbox is open. An unsupported value, or removing the attribute, unsets it.
   * @default undefined
   */
  @property({ reflect: true, converter: COMBOBOX_SYNC })
  get sync(): PlaceSync | undefined { return this._sync; }
  set sync(next: PlaceSync | undefined) {
    const normalized = COMBOBOX_SYNC.normalizeReflected(this, 'sync', next);
    const old = this._sync;
    if (old === normalized) return;
    this._sync = normalized;
    this.requestUpdate('sync', old);
  }
  private _sync?: PlaceSync;
  private readonly strategy = new PositioningStrategyState(this, 'fixed');
  /**
   * CSS positioning scheme the listbox is laid out with -- the property `<lr-select>`,
   * `<lr-popover>`, `<lr-dropdown>`, `<lr-tooltip>` and `<lr-color-picker>` all spell the same way.
   * `fixed` (this control's default, and what it has always rendered) positions against the
   * viewport and escapes most clipping ancestors, which is why it suits a typeahead list that
   * usually lives inside a scrollable region; `absolute` positions against the nearest containing
   * block and scrolls with it. An unsupported value resolves back to the default. Like
   * `placement`, a change takes effect the next time the listbox opens.
   *
   * This reports only the instance's own authored value (or the default). When the instance sets
   * nothing, the listbox is placed with the `--lr-positioning-strategy` cascading custom property
   * honoured ahead of that default -- see that `@cssprop`.
   *
   * No `hoist` alias, deliberately, unlike `<lr-select>`. There it is Shoelace's established
   * spelling; here it would be a boolean whose default is `true`, so the attribute could only ever
   * express the value the control already has. Use `positioning-strategy="absolute"` to opt out.
   * @default 'fixed'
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
  /** Visual size — the library-wide `2xs`–`xl` ladder shared with `lr-input`/`lr-select`. The
   *  Web Awesome / Shoelace spellings `small`/`medium`/`large` are accepted for `s`/`m`/`l`, so a
   *  migration is a tag rename with no attribute rewrite. Removing the attribute restores `m`. */
  @property({ reflect: true, converter: declaredDefaultConverter<LyraSize>('m') }) size: LyraSize = 'm';
  /** Rounds the trigger row's corners to a full pill, mirroring `lr-input`'s own `pill`. It is a
   *  single override of `--lr-combobox-radius`, so a consumer setting that property directly still
   *  wins for a bespoke shape. */
  @property({ type: Boolean, reflect: true }) pill = false;
  /** Show a clear button while the combobox has something to clear on either axis: a committed
   *  selection, or visible filter text (the open listbox in single-select, any time in `multiple`
   *  mode — a closed single-select shows the selected label, not the query, so a stale query alone
   *  never surfaces the button). Clearing a selection emits `input`/`change`/`lr-clear`; clearing
   *  filter text emits `lr-filter` with an empty `value`; each fires only for the axis that
   *  actually changed. Named after Shoelace's `clearable`; Web Awesome spells the same idea
   *  `with-clear`, which is accepted as an alias so either migration keeps working. */
  @property({ type: Boolean, reflect: true }) clearable = false;
  /** Web Awesome's spelling of {@link clearable}, accepted so a mechanical `wa-` → `lr-` rename
   *  does not silently drop the clear button. Prefer `clearable` in new code. */
  @property({ type: Boolean, attribute: 'with-clear' }) withClear = false;
  /** SSR slot-presence hint for label content. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  /** SSR slot-presence hint for hint content. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  /** Custom selected-tag renderer in multiple mode. Returned strings stay text, never markup. */
  @property({ attribute: false }) getTag?: LyraComboboxTagRenderer;
  /** Additional JavaScript validators run after the intrinsic `required` constraint — the same
   * contract `lr-date-input` implements. Accepts a function, an object with
   * `validate(value, input)`, or the mapped object-validator shape with `checkValidity(input)` and
   * `{ isValid, message, invalidKeys }` results. Object validators can list host
   * `observedAttributes` that should trigger live revalidation. */
  @property({ attribute: false }) validators: LyraComboboxValidator[] = [];
  /** Native editing-assistance attributes forwarded to the wrapped input. */
  @property({ useDefault: true }) autocomplete = 'off';
  @property({ attribute: 'inputmode' }) override inputMode = '';
  @property({ attribute: 'enterkeyhint' }) override enterKeyHint = '';
  /** Native spellchecking forwarded to the filter input. Attribute removal restores this
   * component's declared `false` default instead of the converter's native-HTML `true` fallback. */
  @property({ converter: comboboxSpellcheckConverter, useDefault: true })
  override spellcheck = false;
  @property() override autocapitalize = '';
  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Optional no-match copy override. Omission localizes `noMatches`; a supplied string, including
   * `"No matches"` or `""`, renders verbatim. */
  @property({ attribute: 'empty-text' }) emptyText?: string;
  /** Optional loading-copy override. Omission localizes `loading`; a supplied string, including
   * `"Loading…"` or `""`, renders verbatim. Shown both in the listbox's own loading row and, for a
   * committed value a `source` fetch has never resolved (see `labelFor()`), in place of the raw
   * value on the trigger/tags -- the same key covers both spots. */
  @property({ attribute: 'loading-text' }) loadingText?: string;
  /** Optional capped-list copy override. Omission localizes `comboboxOverflow`; a supplied string,
   * including the built-in English template or `""`, wins verbatim after `{n}` interpolation. */
  @property({ attribute: 'overflow-text' }) overflowText?: string;
  /** Custom predicate `(option, query) => boolean` that replaces the built-in text match when set; `null` uses the built-in folded match. */
  @property({ attribute: false }) filter: OptionFilter | null = null;
  /** Optional bounded async row source. Receives `{ signal, limit: 2000 }`; may return a legacy
   * readonly row array or `{ rows, total? }`. Results are clone-normalized under row/text ceilings. */
  @property({ attribute: false }) source: ComboboxSource | null = null;

  /** How source suggestions behave during a changed query's debounce. `keep` retains them until
   * the request starts. `loading` immediately replaces them with the loading status and prevents
   * activation of the old rows. Applies to `source` and `dataSource`. An unsupported attribute
   * value, or removing the attribute, restores `keep`.
   * @default 'keep' */
  @property({ attribute: 'stale-results', converter: STALE_RESULTS }) staleResults: ComboboxStaleResults = 'keep';

  /**
   * Async option provider in the single-argument call shape: it receives `{ query, signal }` and
   * returns options, or a promise of them. Accepted results are option objects
   * (`{ value, label, disabled? }`, plus any other `source` row field), option elements, a
   * `{ rows, total }` envelope, or a string of option markup. Elements and markup contribute only
   * their `value` attribute, label text and `disabled` state; markup is parsed into an inert
   * document and is never inserted, so it cannot run script; only its top-level `<option>` or
   * `*-option` elements become rows. Only the first 2,000 elements or markup options are read
   * (the reported total counts them all), and an element whose reads throw drops only its own
   * row. Results then pass the same row and text ceilings as `source`.
   *
   * It drives the same async pipeline as {@link source} -- debounce, `lr-options-request`,
   * cancellation, the loading and failed states -- and assigning either provider replaces the
   * other: this property reads `null` once `source` is assigned. `source` keeps its own
   * `(query, { signal, limit })` call shape.
   * @default null
   */
  @property({ attribute: false })
  get dataSource(): ((request: ComboboxRequest) => Promise<ComboboxOptions> | ComboboxOptions) | null {
    return this.#dataSourceAdapter !== null && this.source === this.#dataSourceAdapter
      ? this._dataSource
      : null;
  }
  set dataSource(next: ((request: ComboboxRequest) => Promise<ComboboxOptions> | ComboboxOptions) | null) {
    if (typeof next !== 'function') {
      if (this.#dataSourceAdapter !== null && this.source === this.#dataSourceAdapter) this.source = null;
      this._dataSource = null;
      this.#dataSourceAdapter = null;
      return;
    }
    const provider = next;
    const adapter: ComboboxSource = (query, { signal }) => {
      const owner = this.ownerDocument.defaultView ?? window;
      return Promise.resolve(provider({ query, signal })).then(
        (result) => dataSourceResultToRows(result, owner) as readonly ComboboxSourceRow[] | ComboboxSourceResult
      );
    };
    this._dataSource = provider;
    this.#dataSourceAdapter = adapter;
    this.source = adapter;
  }
  private _dataSource: ComboboxDataSource | null = null;
  #dataSourceAdapter: ComboboxSource | null = null;
  /**
   * Server mode without a provider function: client-side filtering is switched off (`filter` is
   * ignored and every `<lr-option>` child is shown), and each request is announced through
   * `lr-options-request` instead. Typing requests after the `source-delay`/`filter-debounce`
   * wait; opening the listbox and `reload()` request at once. Scheduling a request sets `loading`;
   * the host replaces the `<lr-option>` children for `detail.query` and then sets `loading` back to
   * `false`. A request whose `detail.signal` has aborted was superseded, so its answer should be
   * dropped. While `loading` is set and options are already shown, they stay visible and the
   * in-field `spinner` reports the request; the `loading` row appears only while no option is shown.
   * A `source` or `dataSource` provider takes precedence over this flag.
   * @default false
   */
  @property({ type: Boolean, reflect: true }) server = false;

  /**
   * The option the keyboard is currently on (the `aria-activedescendant` row), or `undefined`
   * while no row is active, the listbox is closed, or the active row has no `<lr-option>` behind
   * it -- an async `source`/`dataSource` row or a synthetic create/unknown-value row. It becomes
   * `undefined` as soon as that option stops being available, for example when a response removes
   * it, and Enter then does nothing to it.
   *
   * Assigning an option moves the keyboard highlight to its row while the listbox is open and the
   * option is shown and available; assigning anything else, including `undefined`, clears the
   * highlight. The write selects nothing and emits no event.
   */
  get currentOption(): LyraOption | undefined {
    if (!this.open || this.activeIndex < 0 || !this.listboxRendered) return undefined;
    const row = this.#navigable[this.activeIndex];
    return row && !row.createInput && row.unknownValue === undefined
      ? this.catalog.optionByRow.get(row)
      : undefined;
  }
  set currentOption(next: LyraOption | undefined) {
    const navigable =
      this.open && this.listboxRendered && next ? this.#navigable : [];
    this.activeIndex = navigable.findIndex((row) => this.catalog.optionByRow.get(row) === next);
  }

  /** Server mode without a provider: requests are announced, never answered here. */
  get #serverRequests(): boolean {
    return this.server && !this.source;
  }

  /** Web Awesome's boolean `autocorrect` IDL; its HTML attribute uses `on`/`off`. */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean) {
    this.autocorrectState.set(next);
  }
  /** Lowercase mapped IDL aliases for the remaining camel-case native spellings. */
  declare inputmode: string;
  declare enterkeyhint: string;

  /** Live text in the native filter input. Programmatic writes are event-silent.
   * @default '' */
  get inputValue(): string {
    return this.query;
  }
  set inputValue(next: string) {
    this.#explicitInputValue = true;
    this.query = next ?? '';
    // Lit skips unchanged bindings. Restore the native field even when a filter listener writes
    // back the last rendered text.
    const input = this.inputEl;
    if (input && input.value !== this.query) input.value = this.query;
    this.activeIndex = -1;
    this.#runSource();
    this.requestUpdate();
  }

  // Only typing and clearing a nonempty query emit `lr-filter`. Programmatic edits (including
  // `setRangeText()`), reset, dismissal and selection stay silent.
  private _query = '';
  @state()
  private get query(): string { return this._query; }
  private set query(next: string) {
    const old = this._query;
    if (next === old) return;
    this._query = next;
    this.requestUpdate('query', old);
    this.#enforceMinimumQuery(true);
  }
  /** Preserve programmatic input while closed, but hide drafts left by a direct `open = false`. */
  #explicitInputValue = false;
  /** `commit="text"`: the user has edited the text since the last commit or close. */
  #textEdited = false;
  @state() private activeIndex = -1;
  @state() private options: LyraOption[] = [];
  @state() private optionsObserved = false;

  private readonly catalog = new ComboboxOptionCatalog(this, this.localize.bind(this), {
    options: () => this.options,
    readOptions: (slot) => {
      if (slot) this.optionsObserved = true;
      this.options = slot ? slot.assignedElements({ flatten: true }).filter(isLyraOptionElement) : [...this.options];
    },
    observed: () => this.optionsObserved,
    rows: () => this.asyncRows,
    settled: () => this.sourceEverSettled,
    locale: () => this.effectiveLocale,
    normalizeActiveIndex: () => this.#normalizeActiveIndex(),
    selectionChanged: (old) => {
      this.#syncFormValue();
      this.catalog.reflectSelected();
      this.#updateValidity();
      this.requestUpdate('value', old);
    },
  });
  // Delay invalid styling until the first interaction.
  @state() private touched = false;
  // Bumped whenever validity is recomputed outside a property write (an observed-attribute change
  // seen by a `validators` entry), so `updated()`'s `data-invalid` reflection re-runs for it.
  // oxlint-disable-next-line no-unused-private-class-members -- each bump schedules a render; tests read the count to prove revalidation ran.
  @state() private validityRevision = 0;
  private validatorAttributeObserver?: () => void;
  // Hide empty label chrome with its required marker. The option slot tracks identity separately.
  private readonly slotPresence = new SlotPresenceController(this);
  /** A provider request is in flight. Combine this with the caller’s {@link loading} flag. */
  @state() private sourceLoading = false;
  /**
   * A retry button cannot be a listbox child. While showing the error, expose a dialog with
   * matching `aria-haspopup` and omit `aria-activedescendant` because no options are mounted.
   */
  @state() private sourceFailed = false;
  #sourceResult?: { query: string; source: ComboboxSource };

  get #hidesStaleSourceResults(): boolean {
    return Boolean(this.source) && this.staleResults === 'loading';
  }

  get #sourceRowsAreStale(): boolean {
    return this.#hidesStaleSourceResults &&
      (this.#sourceResult?.source !== this.source || this.#sourceResult?.query !== this.query);
  }

  get #sourceErrorShown(): boolean {
    return this.sourceFailed && !this.#sourceRowsAreStale;
  }

  get #pending(): boolean {
    if (this.loading || this.sourceLoading) return true;
    if (!this.#sourceRowsAreStale) return false;
    const request = this.sourceDebounce.pendingValue;
    return request?.source === this.source && request?.query === this.query;
  }

  /**
   * Wait for the first success or rejection from this provider before showing unknown labels or
   * badges. The debounce delay precedes `sourceLoading`.
   */
  @state() private sourceEverSettled = false;
  @state() private asyncRows: ComboboxSourceRow[] = [];
  #sourceTotal = 0;
  #sourceTruncated = false;
  readonly #sourceErrorAnnouncements = new AnnouncementSinkController(this, { eager: ['assertive'] });
  /** Plain labels cover missing sanitized markup during loading and on failure. */
  @state() private rowHtml: ReadonlyMap<ComboboxSourceRow, string> = new Map();
  /** True when the current rows carry `html` the sanitizer peer could not render. */
  @state() private rowHtmlUnavailable = false;
  @query('[part="combobox-input"]') private inputEl?: HTMLInputElement;
  // Read the option slot on first update as well as on `@slotchange`.
  @query('slot:not([name])') private optionsSlot?: HTMLSlotElement;
  /** Cancel in the realm that scheduled the debounce, even after cross-document adoption. */
  private readonly sourceDebounce = new DebounceController<ComboboxSourceRequest>(
    0,
    (request) => this.#runSourceRequest(request),
    () => this.ownerDocument.defaultView,
  );
  #sourceToken = 0;
  /** Replay a refresh requested while closed on the next open. */
  #refreshQueued = false;
  /** Cancel the fetch on a newer query or disconnect. */
  #sourceAbort?: AbortController;
  // Warm up once per provider so renders cannot keep restarting the debounce.
  #sourceWarmed = false;
  /** The rows of the latest render, indexed by each option's `data-index` for the delegated click. */
  #clickRows: readonly ComboboxSourceRow[] = [];

  private internals: ElementInternals;
  private _open = false;
  private validityController: FormControlController;
  /** Consumer-supplied validation message reflected through `custom-error`. */
  declare customError: string | null;
  // Re-enabling a fieldset must preserve the control’s own disabled state.
  #fieldsetDisabled = false;
  #listId = nextId('combobox-list');
  #inputId = nextId('combobox-input');
  @state() private listboxPositioned = false;
  private readonly listbox = new ComboboxListbox(
    this, this.strategy,
    () => { this.listboxPositioned = true; },
    () => this.#sourceErrorShown,
    () => {
      if (this.catalog.commitsText && this.#textEdited && !this.#interactionBarred) this.#commitText(this.query);
    },
  );
  @state() private listboxHidden = true;
  /** Rows mount on first open, so a closed picker with hundreds of options stays cheap. */
  @state() private listboxRendered = false;

  #isFirstUpdate = true;
  #openVetoed = false;
  #minimumQueryClosePending = false;
  #minimumQueryCloseUnpainted = false;
  /**
   * Defer `hide()` cleanup until `lr-hide` accepts the transition to preserve the draft,
   * highlight and results on veto.
   */
  #closeCleanupPending = false;
  private _multiple = false;
  private _disabled = false;
  private _required = false;
  private _readonly = false;

  private _name = '';
  #validationTargetOverride?: HTMLElement;
  // Guard counts synchronously before tag slicing or row capping can use them.
  /**
   * Bounds the popup to roughly this many option rows, leaving the rest reachable by scrolling.
   *
   * This is the third and last of three similarly-named caps, which is exactly the confusion this
   * property exists to end -- each does something different:
   * - `visibleOptions` (this one) caps how many suggestion rows are **visible** at once. Purely
   *   presentational: every row is still rendered and still reachable by scrolling.
   * - `maxOptionsVisible` caps how many **selected tags** are shown in multi-select before the
   *   "+N" summary. Nothing to do with the suggestion list.
   * - `maxRender` caps how many suggestion rows are **rendered into the DOM at all**, as a
   *   performance ceiling; rows past it do not exist and are summarized by `option-overflow`.
   *
   * Unset imposes no bound of its own, leaving the listbox's existing max-height behavior exactly
   * as it was. Zero, negative, and non-finite values normalize to unset rather than collapsing the
   * popup.
   */
  @property({ converter: blankNumberConverter(undefined), attribute: 'visible-options' }) visibleOptions?: number;

  private _maxOptionsVisible = 3;
  private _maxRender = 200;
  private _sourceDelay = 200;
  private _minQueryLength = 0;

  constructor() {
    super();
    // The accessor-backed default still reflects, as it did as a plain reflected field.
    this.requestUpdate('commit', undefined);
    this.validityController = new FormControlController(this, {
      invalid: (init) => this.emit('lr-invalid', null, init),
      interacted: this.#markInteracted,
      customError: () => this.validityController.customValidityMessage,
    });
    this.internals = this.validityController.formInternals;
    new GlassScrollLayer(this, '[part="listbox"]', () => this.open);

  }

  get form(): HTMLFormElement | null {
    return getFormOwner(this.internals);
  }
  set form(owner: FormOwnerValue) {
    setFormOwner(this, owner);
  }

  /** Native element used as the constraint-validation focus anchor. */
  get validationTarget(): HTMLElement | undefined {
    return this.#validationTargetOverride ?? this.inputEl ?? undefined;
  }
  set validationTarget(next: HTMLElement | undefined) {
    this.#validationTargetOverride = next ?? undefined;
    this.validityController.refreshAnchor();
  }

  /** Clears consumer-supplied validity and restores the current intrinsic constraints. */
  resetValidity(): void {
    this.validityController.setCustomValidity('');
    this.#updateValidity();
  }

  /** The internal native filter input, for direct DOM access when needed. */
  get input(): HTMLInputElement | null {
    return this.inputEl ?? null;
  }

  get selectionStart(): number | null {
    return this.inputEl?.selectionStart ?? null;
  }

  set selectionStart(value: number | null) {
    if (this.inputEl) this.inputEl.selectionStart = value;
  }

  get selectionEnd(): number | null {
    return this.inputEl?.selectionEnd ?? null;
  }

  set selectionEnd(value: number | null) {
    if (this.inputEl) this.inputEl.selectionEnd = value;
  }

  get selectionDirection(): LyraComboboxSelectionDirection | null {
    // Preserve the published pre-render sentinel while keeping the established accessor type.
    return this.inputEl?.selectionDirection as LyraComboboxSelectionDirection | null;
  }

  set selectionDirection(value: LyraComboboxSelectionDirection | null) {
    if (this.inputEl) this.inputEl.selectionDirection = value;
  }

  /** A disabled or readonly control cannot stay open, so closing it is policy, not a request. */
  get #interactionBarred(): boolean {
    return isLiveDisabled(this) || this.readonly;
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.inputEl?.focus(options);
  }

  override blur(): void {
    this.inputEl?.blur();
  }

  /** Activates the trigger the same way a real mouse click on `[part='combobox']` would --
   *  focuses the filter input and opens the listbox (mirrors `onComboMouseDown` below). Without
   *  this override, `HTMLElement.prototype.click()` on the host is a no-op: a custom element has
   *  no native click activation behavior of its own, so a generic form-submit helper, test
   *  utility, or automation script calling `.click()` on `<lr-combobox>` directly (rather than on
   *  its shadow-internal parts) would otherwise silently do nothing. */
  override click(): void {
    if (isLiveDisabled(this)) return;
    this.inputEl?.focus();
    void this.show();
  }

  /** Selects all text in the filter input. */
  select(): void {
    this.input?.select();
  }

  /** Sets the native filter input selection. */
  setSelectionRange(start: number | null, end: number | null, direction: LyraComboboxSelectionDirection = 'none'): void {
    this.input?.setSelectionRange(start, end, direction);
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
    const input = this.inputEl;
    if (!input) return;
    setNativeRangeText(input, replacement, start, end, selectMode);
    this.#explicitInputValue = true;
    this.query = input.value;
    this.activeIndex = -1;
    this.#runSource();
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | undefined {
    return this.validationTarget;
  }

  #localDescriptionIds = '';
  #externalDescriptionLease?: NativeControlDescriptionLease;

  #syncExternalDescription(): void {
    if (!this.isConnected) return;
    const target = this.renderRoot.querySelector<HTMLElement>('[part="combobox-input"]');
    if (!target) return;
    if (this.#externalDescriptionLease) this.#externalDescriptionLease.update(target);
    else this.#externalDescriptionLease = acquireNativeControlDescription(this, target, () => this.#localDescriptionIds);
  }

  #releaseExternalDescription(): void {
    this.#externalDescriptionLease?.release();
    this.#externalDescriptionLease = undefined;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.#syncExternalDescription();
    this.#updateValidity();
    // A reconnect rebuilds the observer against the (possibly new) owning document.
    if (this.hasUpdated) this.#syncValidatorAttributeObserver();
    if (this.hasUpdated) {
      queueMicrotask(() => {
        if (this.open) this.#reconnectOpenPopup();
        else if (
          this.source &&
          this.catalog.requested.length &&
          this.asyncRows.length === 0
        ) {
          this.#runSource('');
        }
      });
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.listbox.popup.cancel();
    this.#releaseExternalDescription();
    if (this.hasUpdated) this.#syncExternalDescription();
    this.listboxPositioned = false;
    this.listbox.invalidate();
    this.listbox.detach();
    const abort = this.#detachSourceRequest();
    this.sourceLoading = false;
    abort?.abort();
    this.#sourceErrorAnnouncements.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Capture this before Lit sets `hasUpdated` ahead of the first `updated()` call.
    this.#isFirstUpdate = !this.hasUpdated;
    this.#enforceMinimumQuery(false);
    this.#announceOpenTransition(changed);
    // Rows public loading hid do not keep a stale highlight for the list that returns.
    if (changed.has('loading')) this.#normalizeActiveIndex();
    if (this.open) {
      this.listboxHidden = false;
      this.listboxRendered = true;
    } else if (changed.has('open') && this.#interactionBarred) this.listboxHidden = true;
    if (changed.has('open') && !this.#openVetoed) this.listboxPositioned = false;
    if (changed.has('open') && this.#openVetoed) {
      this.#closeCleanupPending = false;
    } else if (changed.has('open') && !this.open) {
      let abort: AbortController | undefined;
      if (this.#hidesStaleSourceResults && changed.get('open') === true) {
        abort = this.#detachSourceRequest();
        this.sourceLoading = false;
      }
      this.#finalizeCloseState();
      abort?.abort();
    }
    if (changed.has('server') && !this.source && changed.get('server') !== undefined) {
      // Leaving or entering server mode retires any request the previous mode had in flight.
      this.#detachSourceRequest()?.abort();
    }
    if (changed.has('source')) {
      this.#detachSourceRequest()?.abort();
      this.sourceLoading = false;
      this.sourceFailed = false;
      this.sourceEverSettled = false;
      this.#sourceResult = undefined;
      this.asyncRows = [];
      this.rowHtml = new Map();
      this.rowHtmlUnavailable = false;
      if (!this.multiple) {
        this.catalog.selectedRowsByValue.delete('');
        this.catalog.selectedLabelsByValue.delete('');
      }
      this.catalog.preferences = [];
      this.#sourceTotal = 0;
      this.#sourceTruncated = false;
      this.activeIndex = -1;
      this.#sourceWarmed = false;
      if (this.source && this.open) this.#runSource();
    }
    if (!this.multiple && this.catalog.requested[0] === '' &&
      (changed.has('options') || changed.has('asyncRows') || changed.has('source'))) {
      this.#syncFormValue();
      this.#updateValidity();
      this.validityRevision++;
    }
    // Fetch labels for preselected values even while closed so the input and chips can show them
    // before the first open.
    if (
      !this.#sourceWarmed &&
      this.source &&
      (this.catalog.requested.length > 0 ||
        (this.catalog.pendingValues?.length ?? 0) > 0) &&
      this.asyncRows.length === 0
    ) {
      this.#sourceWarmed = true;
      this.#runSource(this.#hidesStaleSourceResults && this.open ? this.query : '');
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // happy-dom through at least 20.14.5 omits the initial slotchange. Collect only assigned
    // options so later additions can still seed defaults. A microtask avoids reactive writes
    // inside firstUpdated() and runs before callers resume from awaiting updateComplete.
    const slot = this.optionsSlot;
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => {
        this.optionsObserved = true;
        if (s.assignedElements({ flatten: true }).some(isLyraOptionElement)) {
          this.catalog.collectOptionsFromSlot(s);
        }
      });
    });
  }

  /** Submitted field name.
   * @default '' */
  get name(): string {
    return this._name;
  }
  set name(next: string | null) {
    const old = this._name;
    this._name = next ?? '';
    reflectFormName(this, this._name);
    this.#syncFormValue();
    this.requestUpdate('name', old);
  }

  /** Enables multiple selection.
   * @default false */
  get multiple(): boolean {
    return this._multiple;
  }
  set multiple(next: boolean) {
    const old = this._multiple;
    this._multiple = Boolean(next);
    this.toggleAttribute('multiple', this._multiple);
    this.catalog.reflectSelected();
    this.#syncFormValue();
    this.#updateValidity();
    this.requestUpdate('multiple', old);
  }

  /** Disables every interactive sub-control.
   * @default false */
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.toggleAttribute('disabled', this._disabled);
    this.#fieldsetDisabled =
      this.validityController?.fieldsetDisabled(this.#fieldsetDisabled) ?? this.#fieldsetDisabled;
    if (this._disabled) void this.hide();
    // Disabling also clears constraint violations.
    this.#updateValidity();
    this.requestUpdate('disabled', old);
  }

  /** Requires at least one committed selection.
   * @default false */
  get required(): boolean {
    return this._required;
  }
  set required(next: boolean) {
    const old = this._required;
    this._required = Boolean(next);
    this.toggleAttribute('required', this._required);
    this.#updateValidity();
    this.requestUpdate('required', old);
  }

  /** Forwards native read-only behavior to the internal filter input: the committed value stays
   *  fixed and still submits with the form, the control remains focusable, selectable and
   *  copyable, but no popup opens and no edit -- typed, picked, or a tag/clear-button removal --
   *  can change it. Mirrors `<lr-input>`'s own `readonly`; bars constraint validation exactly like
   *  `disabled` -- see `isBarredFromValidation()`. A `setCustomValidity()` error is kept but not
   *  enforced while barred, and `reportValidity()` then does not mark the control interacted.
   * @default false */
  get readonly(): boolean {
    return this._readonly;
  }
  set readonly(next: boolean) {
    const old = this._readonly;
    this._readonly = Boolean(next);
    this.toggleAttribute('readonly', this._readonly);
    if (this._readonly) void this.hide();
    this.#updateValidity();
    this.requestUpdate('readonly', old);
  }

  /** The selected value(s): a string in single mode, a string[] in `multiple` mode.
   *
   *  Assigning `undefined` or `null` clears the selection. In single mode, `''` selects a
   *  matching empty-valued option or async row when available. Without one it leaves the
   *  placeholder visible and a required control reports `valueMissing`. Nonempty unmatched
   *  strings still commit. Under `commit="text"`, empty text always clears the selection.
   *
   *  `LyraPickerValue<Multiple>` narrows to `string` on a `LyraCombobox<false>` and `string[]` on a
   *  `LyraCombobox<true>`; the unnarrowed default resolves to the published union below, which is
   *  why the manifest type is pinned here rather than left to the inferred alias name.
   *  @type {string | string[]} */
  get value(): LyraPickerValue<Multiple> {
    return (
      this.multiple ? [...this.catalog.selected] : this.catalog.selected[0] ?? ''
    ) as LyraPickerValue<Multiple>;
  }
  set value(next: LyraPickerValue<Multiple> | null | undefined) {
    // A newer value write supersedes a deferred `selectedRows` write still waiting for its rows.
    this.catalog.pendingValues = undefined;
    this.catalog.setValue(next, true);
  }

  /** The form reset selection. A pristine combobox tracks changes to this value.
   * @default ''
   * @type {string | string[]} */
  get defaultValue(): LyraPickerValue<Multiple> {
    return (this.multiple ? [...this.catalog.defaults] : this.catalog.defaults[0] ?? '') as LyraPickerValue<Multiple>;
  }
  set defaultValue(next: LyraPickerValue<Multiple> | null | undefined) {
    const old = this.defaultValue;
    this.catalog.setDefault(next);
    this.requestUpdate('defaultValue', old);
  }

  #requestingSelection = false;

  /** Maximum number of selected-value **tags** shown before the rest collapse behind a "+N" tag
   *  (multi-select only). Sanitized to a finite, non-negative integer.
   *
   *  Not to be confused with the two caps on the suggestion list: `visibleOptions` bounds how many
   *  suggestion rows are visible at once, and `maxRender` bounds how many are rendered at all.
   *  This one only ever concerns the tags for values already chosen.
   * @default 3 */
  get maxOptionsVisible(): number {
    return this._maxOptionsVisible;
  }
  set maxOptionsVisible(next: number) {
    const old = this._maxOptionsVisible;
    this._maxOptionsVisible = finiteCount(next, 3);
    this.requestUpdate('maxOptionsVisible', old);
  }

  /** Maximum number of suggestion rows **rendered into the DOM at all** before the rest collapse
   *  behind the overflow indicator. Selected and active rows share an absolute 1,000-row ceiling;
   *  the active row has priority, so oversized selections cannot all remain mounted. This
   *  is a performance ceiling, not a visible-height affordance: rows past it do not exist and
   *  cannot be scrolled to. Use `visibleOptions` to bound the popup's height while keeping every
   *  row reachable, and `maxOptionsVisible` for the selected-tag cap. Sanitized to a finite,
   *  non-negative integer capped at 1,000.
   *
   *  Rows render in full rather than as a recycled scroll window, because the filter input's
   *  `aria-activedescendant` is an IDREF and can only resolve within its own tree scope — rows
   *  hosted inside a nested windowing element would sit one shadow root deeper than the input
   *  that must point at them. Raising this to cover a few-hundred-entry list (countries,
   *  currencies, time zones) is the intended use; past roughly a thousand rows, `source` narrows
   *  the set before it becomes DOM and is the better tool. */
  get maxRender(): number {
    return this._maxRender;
  }
  /** Debounce (ms) between the last keystroke and the `source` call. Sanitized to a finite
   *  duration clamped to `[0, browser-timer-ceiling]`; `0` fires on every keystroke, a
   *  non-finite value falls back to the `200` default. */
  get sourceDelay(): number {
    return this._sourceDelay;
  }
  set sourceDelay(next: number) {
    const old = this._sourceDelay;
    this._sourceDelay = finiteDuration(next, 200);
    this.requestUpdate('sourceDelay', old);
  }

  /**
   * Alias of {@link sourceDelay} (attribute `filter-debounce`): the typing debounce before a
   * `source`/`dataSource` call or a `server`-mode request. Its default stays `200`, this
   * component's established typing debounce, where Web Awesome waits `250`; set
   * `filter-debounce="250"` to match that timing exactly.
   * @default 200
   */
  get filterDebounce(): number {
    return this.sourceDelay;
  }
  set filterDebounce(next: number) {
    this.sourceDelay = next;
  }

  /** Minimum Unicode code points in the trimmed query before suggestions or source calls are
   * allowed. Counting never changes the displayed or provider query. Zero preserves unrestricted
   * opening and selected-value source warmup; positive values also gate that empty-query warmup.
   * @default 0 */
  get minQueryLength(): number { return this._minQueryLength; }
  set minQueryLength(next: number) {
    const old = this._minQueryLength;
    this._minQueryLength = finiteCount(next);
    this.#enforceMinimumQuery(this.open || this.#explicitInputValue);
    this.requestUpdate('minQueryLength', old);
  }

  #meetsMinimumQuery(query: string): boolean {
    const minimum = this._minQueryLength;
    if (minimum === 0) return true;
    const trimmed = query.trim();
    let count = 0;
    for (let index = 0; index < trimmed.length; index += trimmed.codePointAt(index)! > 0xffff ? 2 : 1) {
      if (++count >= minimum) return true;
    }
    return false;
  }

  /** A threshold close keeps the editing draft; ordinary dismissal has different reset semantics. */
  #enforceMinimumQuery(preserveDraft: boolean): void {
    if (this.#meetsMinimumQuery(this.query)) return;
    const abort = this.#detachSourceRequest();
    const token = this.#sourceToken;
    this.#refreshQueued = false;
    this.sourceLoading = false;
    this.sourceFailed = false;
    this.#sourceResult = undefined;
    if (this.asyncRows.length) this.asyncRows = [];
    if (this.rowHtml.size) this.rowHtml = new Map();
    this.#sourceTotal = 0;
    this.#sourceTruncated = false;
    this.activeIndex = -1;
    abort?.abort();
    // Retire old transient state before an abort listener can install newer work.
    if (token !== this.#sourceToken || this.#meetsMinimumQuery(this.query)) return;
    this.#closeCleanupPending = false;
    if (preserveDraft) this.#explicitInputValue = true;
    this.#minimumQueryClosePending ||= this.open;
    this.open = false;
    this.listboxHidden = true;
    this.listboxRendered = false;
    this.listboxPositioned = false;
    this.listbox.popup.cancel();
  }

  set maxRender(next: number) {
    const old = this._maxRender;
    this._maxRender = Math.min(finiteCount(next, 200), MAX_RENDER_ROWS);
    this.requestUpdate('maxRender', old);
  }

  /** Provider-side match count for the latest accepted source response, before component caps. */
  get sourceTotal(): number {
    return this.#sourceTotal;
  }

  /** Whether the latest response contained or reported more rows than the bounded retained set. */
  get sourceTruncated(): boolean {
    return this.#sourceTruncated;
  }

  /** Structured rows corresponding to the current selection, including opaque async-row data.
   * Assigning rows from the current local or async source maps their stable `value` fields back to
   * controlled selection. Detached values are ignored, duplicates collapse, single mode keeps the
   * first row, and the write is silent like `value`. A property binding that arrives before local
   * options or async rows is deferred until that source resolves; a later `value` write, user
   * commit or form reset drops the deferred write. Read rows remain detached snapshots. */
  get selectedRows(): ComboboxSourceRow[] {
    return this.catalog.selectedRows;
  }

  set selectedRows(next: readonly ComboboxSourceRow[]) {
    if (this.catalog.setSelectedRows(next)) {
      this.#sourceWarmed = true;
      this.#runSource('');
    }
  }

  get #barredFromValidation(): boolean {
    return isBarredFromValidation(this, this.internals);
  }

  #syncValidatorAttributeObserver(): void {
    this.validatorAttributeObserver?.();
    this.validatorAttributeObserver = this.isConnected
      ? observeValidatorAttributes(this, this.validators, () => {
          this.#updateValidity();
          this.validityRevision++;
        })
      : undefined;
  }

  #updateValidity(): void {
    if (this.#barredFromValidation) {
      // Barred controls skip validators and clear stale flags such as valueMissing.
      this.validityController.setValidity({});
      this.#syncCustomStates();
      return;
    }
    const flags: ValidityStateFlags = {};
    let message: IntrinsicValidityMessage = '';
    if (this.required && this.catalog.selected.length === 0) {
      flags.valueMissing = true;
      message = () => this.localize('comboboxRequired');
    }
    const configured = runFormValidators(this.validators, this.value, this, () => this.localize('valueInvalid'));
    if (configured.flags) Object.assign(flags, configured.flags);
    if (configured.message) message = configured.message;
    this.validityController.setValidity(flags, message);
    this.#syncCustomStates();
  }

  /**
   * Multiple selection needs array values, so this control drives ElementInternals directly. Gate
   * the user-validity states from `internal/custom-states.ts` on interaction.
   */
  #syncCustomStates(): void {
    syncValidityStates(this.internals, {
      required: this.required,
      hasInteracted: this.touched,
      barred: this.#barredFromValidation,
    });
    setCustomState(this.internals, 'blank', this.catalog.selected.length === 0);
    setCustomState(this.internals, 'disabled', this.effectiveDisabled);
    this.#syncLoadingStates();
  }

  /** Whether the latest render showed the listbox's loading row (`showing-loading-row`). */
  #loadingRowShown = false;

  #syncLoadingStates(): void {
    setCustomState(this.internals, 'loading', this.#pending);
    setCustomState(this.internals, 'showing-loading-row', this.#loadingRowShown);
  }

  #syncFormValue(): void {
    const state = JSON.stringify(this.catalog.selected);
    if (this.multiple) {
      // FormData submits its own keys. An unnamed multi-select must contribute no entries.
      if (!this.name) {
        this.internals.setFormValue(null, state);
        return;
      }
      const fd = new FormData();
      for (const v of this.catalog.selected) fd.append(this.name, v);
      this.internals.setFormValue(fd, state);
    } else {
      this.internals.setFormValue(this.catalog.selected[0] ?? '', state);
    }
  }

  /** Effective disabled state: this element's own `disabled` OR an ancestor
   *  `<fieldset disabled>`'s inherited state -- mirrors native `<input>`, whose
   *  own `disabled` IDL property/attribute is never mutated by a fieldset. */
  get effectiveDisabled(): boolean {
    return this.disabled || this.#fieldsetDisabled;
  }

  formResetCallback(): void {
    // Clear interaction before validating reset values so required fields stay pristine.
    this.touched = false;
    this.catalog.reset();
    this.query = '';
    this.#explicitInputValue = false;
    this.#textEdited = false;
  }
  formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    let selected: string[] = [];
    if (typeof state === 'string') {
      try {
        const parsed: unknown = JSON.parse(state);
        if (
          Array.isArray(parsed) &&
          parsed.every((value) => typeof value === 'string')
        )
          selected = parsed;
      } catch {
        // Malformed persisted state restores an empty selection.
      }
    }
    // Slicing preserves an empty selection even when an empty string is a valid option.
    this.#assignValue(this.multiple ? selected : selected.slice(0, 1));
    this.catalog.restored = true;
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
    this.#fieldsetDisabled = disabled;
    if (wasDisabled === this.effectiveDisabled) return;
    if (disabled) void this.hide();
    // Cascaded disablement bars constraint validation exactly like the control's own `disabled`.
    this.#updateValidity();
    this.requestUpdate();
  }
  #markInteracted = (): void => {
    if (this.touched) return;
    this.touched = true;
    this.#updateValidity();
  };
  checkValidity(): boolean {
    // Validators can change their answers without any reactive property changing.
    return this.validityController.checkValidity(() => this.#updateValidity());
  }
  reportValidity(): boolean {
    return this.validityController.reportValidity(() => {
      // Barred controls report valid without marking interaction.
      if (!this.#barredFromValidation) this.touched = true;
      this.#updateValidity();
    });
  }

  /**
   * Sets or clears a consumer-supplied validation error — the standard channel for a rejection no
   * client-side constraint can express ("that option is no longer available"). A non-empty
   * `message` raises `customError` and becomes `validationMessage`, so the control fails
   * `checkValidity()`, blocks submission, and matches `:state(invalid)`; `''` clears it.
   *
   * Clearing restores the control's own computed validity rather than forcing it valid: a
   * `required` combobox with nothing chosen stays `valueMissing`. The custom error also survives
   * every intrinsic recomputation in between (each selection/`required` change re-runs
   * `updateValidity()`) and a `form.reset()` — matching a native control, where only another
   * `setCustomValidity('')` clears it.
   *
   * The message is caller-supplied content, so it is used verbatim and never localized here.
   */
  setCustomValidity(message: string): void {
    this.validityController.setCustomValidity(message ?? '');
    this.#syncCustomStates();
  }

  override disconnectedCallback(): void {
    this.catalog.cancelWrites();
    this.listboxHidden = true;
    this.#releaseExternalDescription();
    this.listbox.popup.cancel();
    this.listboxPositioned = false;
    this.validatorAttributeObserver?.();
    this.validatorAttributeObserver = undefined;
    super.disconnectedCallback();
    this.listbox.invalidate();
    // Cancel any in-flight source request so its fetch is aborted on disconnect.
    const abort = this.#detachSourceRequest();
    this.sourceLoading = false;
    abort?.abort();
    this.listbox.detach();
    // Reset open so a reparented popup will rebind positioning and outside presses on reopening.
    this.open = false;
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined && this.catalog) this.catalog.epoch++;
    super.requestUpdate(...args);
  }

  get #renderedRows(): { rows: readonly ComboboxSourceRow[]; overflow: number } {
    // A server request keeps its slotted options visible. Other pending lists render only status.
    if (this.#sourceErrorShown || this.#sourceRowsAreStale || (!this.#serverRequests && this.#pending)) {
      return { rows: [], overflow: 0 };
    }
    return this.catalog.renderedRows(this.activeIndex);
  }

  get #navigable(): readonly ComboboxSourceRow[] {
    return this.catalog.navigableRows(this.#renderedRows.rows);
  }

  /** Clamp to enabled rows after catalog changes, preserving the untouched cursor at -1. */
  #normalizeActiveIndex(): void {
    if (this.activeIndex < 0) return;
    const navigableCount = this.#navigable.length;
    this.activeIndex = Math.min(this.activeIndex, navigableCount - 1);
  }

  get #displayValue(): string {
    if (this.multiple || this.open || this.#explicitInputValue)
      return this.query;
    return this.catalog.selected[0] !== undefined ? this.catalog.labelFor(this.catalog.selected[0]) : '';
  }

  /**
   * Handle `lr-show` and `lr-hide` in willUpdate() so a veto restores `open` before reflection or
   * paint. This also covers direct property writes.
   */
  #announceOpenTransition(changed: PropertyValues): void {
    this.#openVetoed = false;
    this.#minimumQueryCloseUnpainted = false;
    const minimumClose = this.#minimumQueryClosePending;
    this.#minimumQueryClosePending = false;
    if (minimumClose && !this.open) {
      if (!this.#isFirstUpdate && changed.has('open') && changed.get('open') === true && this.isConnected) {
        emitPopupEvent(this, 'lr-hide', false);
        // A hide listener may explicitly start a new eligible opening.
        if (!this.open) return;
      } else {
        this.#minimumQueryCloseUnpainted = true;
        return;
      }
    }
    const closeAfterPositioningFailure = !this.open && this.listbox.placementFailed;
    this.listbox.placementFailed = false;
    if (!changed.has('open') || this.#isFirstUpdate || (!this.open && this.#interactionBarred)) return;
    // Removal and failed positioning cannot honour a veto: neither can keep a usable listbox open.
    if (!this.isConnected || closeAfterPositioningFailure) {
      emitPopupEvent(this, 'lr-hide', false);
      return;
    }
    this.#openVetoed = this.listbox.popup.announce(this.open, () => {
      this.open = !this.open;
    });
  }

  /** Reopen free-text mode with the committed text ready to edit. */
  get #openingQuery(): string {
    return this.catalog.commitsText && !this.#textEdited && !this.#explicitInputValue ? this.catalog.selected[0] ?? '' : this.query;
  }

  /** Opens the listbox and resolves after `lr-after-show`; a below-minimum query resolves
   * immediately without starting an opening. */
  show(): Promise<void> {
    if (this.open || this.#interactionBarred) return Promise.resolve();
    const openingQuery = this.#openingQuery;
    if (this.query !== openingQuery) {
      this.query = openingQuery;
      this.#runSource();
    }
    if (!this.#meetsMinimumQuery(this.query)) return Promise.resolve();
    const settled = this.listbox.popup.wait(true);
    this.open = true;
    if (!this.open) this.listbox.popup.release('lr-after-show');
    return settled;
  }
  /** Closes the listbox and resolves after `lr-after-hide`. */
  hide(): Promise<void> {
    if (!this.open) return Promise.resolve();
    const settled = this.listbox.popup.wait(false);
    this.#closeCleanupPending = true;
    this.open = false;
    return settled;
  }

  #finalizeCloseState(): void {
    if (!this.#closeCleanupPending) return;
    this.#closeCleanupPending = false;
    this.activeIndex = -1;
    // Discard abandoned single-select filters on dismissal. Multiple mode keeps a visible search
    // field beside the tags.
    if (!this.multiple) {
      const queryChanged = this.query !== '';
      this.query = '';
      this.#explicitInputValue = false;
      this.#textEdited = false;
      if (queryChanged && this.source) {
        this.#sourceResult = undefined;
        this.asyncRows = [];
        if (this.rowHtml.size) this.rowHtml = new Map();
        this.sourceFailed = false;
        this.#sourceTotal = 0;
        this.#sourceTruncated = false;
      }
    }
  }

  #reconnectOpenPopup(): void {
    if (!this.isConnected || !this.open) return;
    this.listbox.activate();
    if (this.source && (this.asyncRows.length === 0 || this.#sourceRowsAreStale)) this.#runSource();
  }

  private syncVisibleOptionsCap(): void {
    this.listbox.syncVisibleOptionsCap(
      typeof this.visibleOptions === 'number' ? finiteCount(this.visibleOptions, 0) : 0,
    );
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.#syncExternalDescription();
    this.#syncLoadingStates();
    // Remeasure when rows or their heights can change, including late status and sanitized markup
    // updates. Highlight changes alone need no layout read.
    if (changed.has('visibleOptions') || changed.has('open') || changed.has('query') ||
        changed.has('options') || changed.has('asyncRows') || changed.has('maxRender') ||
        changed.has('value') || changed.has('listboxPositioned') || changed.has('strings') ||
        changed.has('lang') || changed.has('size') || changed.has('filter') ||
        changed.has('allowCreate') || changed.has('withUnknownOption') || changed.has('rowHtml') ||
        changed.has('rowHtmlUnavailable') || changed.has('sourceLoading') || changed.has('sourceFailed') ||
        changed.has('loading')) this.syncVisibleOptionsCap();
    // A veto restores `open` but leaves it in the change set. Keep the popup intact.
    if (changed.has('open') && !this.#openVetoed) {
      if (this.open && this.isConnected) {
        this.listbox.activate();
        if (!this.#isFirstUpdate) {
          void this.#settleTransition('lr-after-show');
        }
        // Debounce here to avoid writing `loading` during updated().
        if (this.#refreshQueued) {
          this.#refreshQueued = false;
          this.#runSource();
        } else if (this.source && (this.asyncRows.length === 0 || this.#sourceRowsAreStale)) {
          this.#runSource();
        } else if (this.#serverRequests) {
          // Skip the typing delay but defer writing `loading` until after updated().
          queueMicrotask(() => {
            if (this.open && this.#serverRequests) this.#runSource(this.query, true);
          });
        }
      } else if (!this.open) {
        this.listbox.close();
        if (this.#interactionBarred || this.#minimumQueryCloseUnpainted) {
          this.listbox.popup.cancel();
        } else if (!this.#isFirstUpdate) {
          void this.#settleTransition('lr-after-hide');
        }
      } else {
        this.listbox.close(false);
      }
    } else if (changed.has('open') && this.#openVetoed) {
      this.listbox.restoreFocus = true;
    }
    // Reposition when `sync` changes so the positioner releases its old inline width.
    if ((changed.has('topLayer') || changed.has('sync')) && (!changed.has('open') || this.#openVetoed) && this.open && this.isConnected) {
      this.listbox.invalidate();
      this.listbox.position();
    }
    if (changed.has('name')) this.#syncFormValue();
    if (changed.has('validators')) {
      this.#updateValidity();
      this.#syncValidatorAttributeObserver();
    }
    this.toggleAttribute(
      'data-invalid',
      !this.#barredFromValidation && this.touched && !this.internals.validity.valid
    );
    if (changed.has('activeIndex') || changed.has('listboxPositioned')) {
      const listbox = this.renderRoot.querySelector<HTMLElement>('[part="listbox"]');
      const row = listbox?.querySelector<HTMLElement>('[part="option"][data-active]');
      if (listbox && row) revealRow(listbox, row);
    }
  }

  #settleTransition(event: 'lr-after-show' | 'lr-after-hide'): Promise<void> {
    return this.listbox.popup.settle(event, {
      waitForPosition: async (stale) => {
        while (this.open && !this.listboxPositioned) {
          const readiness = this.listbox.ready;
          const positioned = await readiness;
          if (stale()) return false;
          if (positioned) break;
          if (readiness === this.listbox.ready) return false;
        }
        return true;
      },
      conceal: () => { this.listboxHidden = true; this.listboxRendered = false; },
    });
  }

  /** Native edits keep InputEvent metadata. Selection details use lr-prefixed events. */
  #emitValueEvents(rowData?: readonly unknown[], action?: { value: string; previousValue: string }): void {
    // Widen the unresolved Multiple parameter so TypeScript can check both event detail shapes.
    const self = this as unknown as LyraCombobox<boolean>;
    const data = rowData ? [...rowData] : this.catalog.rowSlots().map((row) => row?.data);
    const previousValue = (this.multiple ? [...this.catalog.previousSelection] : this.catalog.previousSelection[0] ?? '') as LyraPickerDetailValue<boolean>;
    const detail = { value: action?.value ?? self.value, previousValue: action?.previousValue ?? previousValue, data };
    emitValueEvents(self, 'input', detail, detail => self.emit('lr-input', detail));
    emitValueEvents(self, 'change', detail, detail => self.emit('lr-change', detail));
  }

  /** Cast the conditional Multiple type once so all writes use the public setter. */
  #assignValue(next: string | string[] | null | undefined): void {
    this.value = next as LyraPickerValue<Multiple> | null | undefined;
  }

  #acceptsSelection(
    values: string[],
    row?: ComboboxSourceRow,
    occurrences?: readonly (ComboboxOccurrence | undefined)[],
  ): boolean {
    if (this.#requestingSelection) return false;
    const self = this as unknown as LyraCombobox<boolean>;
    const { multiple, open, source } = this;
    const sourceToken = this.#sourceToken;
    const { commitsText } = this.catalog;
    const { clearOnSelect } = this;
    const proposedRows = occurrences
      ? occurrences.map((occurrence, index) => this.catalog.rowForOccurrence(occurrence, values[index]!))
      : this.catalog.rowSlots(values, row);
    const data = proposedRows.map(option => option?.data);
    const option = row && this.catalog.optionByRow.get(row);
    let accepted = false;
    this.#requestingSelection = true;
    try {
      requestThenCommit({
        requestDetail: { value: multiple ? values : values[0] ?? '', previousValue: self.value, data },
        emitRequest: (detail, init: { cancelable: true }) => self.emit('lr-change-request', detail, init),
        guard: this.catalog.guard,
        commit: () => {
          if (this.#interactionBarred || this.multiple !== multiple || this.open !== open ||
              this.source !== source || this.#sourceToken !== sourceToken || this.catalog.commitsText !== commitsText || this.clearOnSelect !== clearOnSelect) return;
          if (option && (!this.renderRoot.querySelector<HTMLSlotElement>('slot:not([name])')?.assignedElements({ flatten: true }).includes(option) ||
              !isCatalogOptionAvailable(option, this) || option.value !== row?.value || !Object.is(option.data, row?.data))) return;
          accepted = true;
        },
      });
    } finally {
      this.#requestingSelection = false;
    }
    return accepted;
  }

  /** Runs the cancelable option-creation contract, then performs its default append/select behavior. */
  #createOption(inputValue: string): void {
    if (this.#interactionBarred) return;
    const event = this.emit('lr-create', { inputValue }, { cancelable: true });
    if (event.defaultPrevented || this.#interactionBarred || !this.allowCreate) return;
    const option = this.ownerDocument.createElement(
      tag('option')
    ) as LyraOption;
    option.setAttribute('value', inputValue);
    option.textContent = inputValue;
    this.#pickRow({ value: inputValue, label: inputValue }, option);
  }

  /** Commits arbitrary text in the single-select custom-value mode without adding an option. */
  #commitCustomValue(inputValue: string): void {
    if (this.#interactionBarred || this.multiple || !inputValue) return;
    const selectionChanged = this.catalog.selected[0] !== inputValue;
    if (selectionChanged && (!this.#acceptsSelection([inputValue]) || !this.allowCustomValue)) return;
    this.touched = true;
    this.catalog.selectedLabelsByValue.set(inputValue, inputValue);
    this.#assignValue(inputValue);
    this.query = '';
    this.#explicitInputValue = false;
    void this.hide();
    if (selectionChanged) this.#emitValueEvents();
  }

  /** Text commits preserve picked row data and return false on veto or withdrawal. */
  #commitText(text: string, row?: ComboboxSourceRow, createdOption?: LyraOption): boolean {
    const changed = (this.catalog.selected[0] ?? '') !== text;
    const values = text ? [text] : [];
    if (changed && !this.#acceptsSelection(values, row, row && [row])) return false;
    if (createdOption) {
      if (!this.allowCreate) return false;
      this.append(createdOption);
    }
    this.touched = true;
    this.#assignValue(values);
    this.query = '';
    this.#explicitInputValue = false;
    this.#textEdited = false;
    void this.hide();
    if (changed) this.#emitValueEvents(row && [row.data]);
    return true;
  }

  #pickRow(row: ComboboxSourceRow, createdOption?: LyraOption): void {
    const sourceOption = this.catalog.optionByRow.get(row);
    if (this.#interactionBarred || row.disabled || (sourceOption && !isCatalogOptionAvailable(sourceOption, this))) return;
    if (row.createInput !== undefined) {
      this.#createOption(row.createInput);
      return;
    }
    if (this.clearOnSelect && !this.multiple) {
      const value = this.catalog.commitsText ? row.label : row.value;
      const previousValue = this.catalog.selected[0] ?? '';
      if (!this.#acceptsSelection([value], row, [row])) return;
      if (createdOption) {
        if (!this.allowCreate) return;
        this.append(createdOption);
      }
      this.touched = true;
      this.catalog.setValue([], true);
      this.query = '';
      this.#explicitInputValue = false;
      this.#textEdited = false;
      void this.hide();
      this.#runSource();
      this.#emitValueEvents([row.data], { value, previousValue });
      this.emit('lr-select', { value: row.value, row: Object.freeze({ ...row }), data: row.data });
      this.emit('lr-activate', { value: row.value });
      return;
    }
    if (this.catalog.commitsText) {
      if (this.#commitText(row.label, row, createdOption)) this.emit('lr-activate', { value: row.value });
      return;
    }
    let values: string[];
    let occurrences: (ComboboxOccurrence | undefined)[] | undefined;
    let removed = false;
    if (this.multiple) {
      // Keep the first occurrence of each other value in selection order.
      const selected = this.catalog.occurrences;
      const byValue = new Map<string, ComboboxOccurrence | undefined>();
      for (const [index, value] of this.catalog.selected.entries()) {
        if (!byValue.has(value)) byValue.set(value, selected[index]);
      }
      removed = byValue.delete(row.value);
      if (!removed) byValue.set(row.value, sourceOption ?? row);
      values = [...byValue.keys()];
      occurrences = [...byValue.values()];
    } else {
      values = [row.value];
    }
    const changed = this.multiple || this.catalog.selected[0] !== row.value;
    if (changed && !this.#acceptsSelection(values, row, occurrences)) return;
    if (createdOption) {
      if (!this.allowCreate) return;
      this.append(createdOption);
      if (occurrences) occurrences[occurrences.length - 1] = createdOption;
    }
    this.touched = true;
    if (removed) this.catalog.selectedRowsByValue.delete(row.value);
    else if (row.unknownValue === undefined) {
      this.catalog.selectedLabelsByValue.set(row.value, row.label);
      if (!this.multiple) this.catalog.selectedRowsByValue.clear();
      this.catalog.selectedRowsByValue.set(row.value, row);
    }
    this.catalog.setValue(values, true, sourceOption, occurrences,
      !removed && row.unknownValue === undefined ? row : undefined);
    this.query = '';
    this.#explicitInputValue = false;
    if (!this.multiple) void this.hide();
    // Refresh the cleared query for the open multi-select or the next single-select opening.
    this.#runSource();
    if (changed) this.#emitValueEvents();
    this.emit('lr-activate', { value: row.value });
  }

  /** Remove tags by position, as in `<lr-select>`. Programmatic values may repeat. */
  readonly #removeValueAt = (index: number): void => {
    if (this.#interactionBarred) return;
    if (index < 0 || index >= this.catalog.selected.length) return;
    const next = this.catalog.selected.filter((_, i) => i !== index);
    const occurrences = this.catalog.occurrences.filter((_, i) => i !== index);
    if (!this.#acceptsSelection(next, undefined, occurrences)) return;
    this.touched = true;
    this.catalog.setValue(next, true, undefined, occurrences);
    this.#emitValueEvents();
  };

  /**
   * Only selection changes emit input, change and lr-clear. Only a changed query emits lr-filter.
   */
  #clear(): boolean {
    if (this.#interactionBarred) return false;
    const hadSelection = this.catalog.selected.length > 0;
    const queryChanged = this.query !== '';
    if (!hadSelection && !queryChanged) return false;
    if (hadSelection && !this.#acceptsSelection([])) return false;
    if (hadSelection) {
      this.touched = true;
      this.#assignValue([]);
    }
    this.query = '';
    this.#explicitInputValue = false;
    this.#textEdited = false;
    this.#runSource();
    if (hadSelection) {
      this.#emitValueEvents();
      this.emit('lr-clear');
    }
    if (queryChanged) this.emit('lr-filter', { value: this.query });
    return true;
  }

  #onInput = (e: Event): void => {
    if (this.#interactionBarred) return;
    this.#explicitInputValue = false;
    this.#textEdited = this.catalog.commitsText;
    this.query = (e.target as HTMLInputElement).value;
    this.activeIndex = -1;
    void this.show();
    this.#runSource();
    this.emit('lr-filter', { value: this.query });
  };

  /**
   * Re-runs the current `source` query.
   *
   * The gap it closes: nothing else could invalidate a *stable* `source`. Reassigning the property
   * is the only other route, and that is a source-IDENTITY change -- it clears `asyncRows`, the
   * totals, and the pending-selection cache, which is the correct reaction to a genuinely
   * different provider and the wrong one for "ask the same provider again". `refresh()` therefore
   * changes nothing about the source, the debounce controller, or its delay: it simply issues one
   * more request for the text already typed, bypassing the debounce wait (the caller IS the
   * intent; there is no keystroke burst to coalesce).
   *
   * Called while the listbox is closed, it queues for the next open rather than fetching, matching
   * the component's existing "only queries while open" behaviour. Without a `source` or `server` mode it does
   * nothing at all -- local `<lr-option>` children are already live DOM.
   */
  refresh(): void {
    if (!this.source && !this.#serverRequests) return;
    if (!this.open) {
      this.#refreshQueued = true;
      return;
    }
    this.#refreshQueued = false;
    this.#runSource(this.query, true);
  }

  /** Alias of {@link refresh}. */
  reload(): void {
    this.refresh();
  }

  #runSource(query = this.query, immediate = false): void {
    const source = this.source;
    if (!source && !this.#serverRequests) return;
    if (!this.#meetsMinimumQuery(query) || !this.#meetsMinimumQuery(this.query)) {
      this.#enforceMinimumQuery(false);
      return;
    }
    const abort = this.#detachSourceRequest();
    const token = this.#sourceToken;
    abort?.abort();
    if (token !== this.#sourceToken || source !== this.source || !this.#meetsMinimumQuery(this.query)) return;
    const ownerWindow = this.ownerDocument.defaultView;
    if (!this.isConnected || !ownerWindow) return;
    const request = { query, token, owner: ownerWindow, source };
    // Server loading spans the debounce delay until the host replaces the options.
    if (!source) this.loading = true;
    if (immediate) {
      this.#runSourceRequest(request);
      return;
    }
    this.sourceDebounce.delayMs = this._sourceDelay;
    this.sourceDebounce.push(request);
    if (this.#sourceRowsAreStale && !this.isUpdatePending) {
      // Opening from updated() must defer status changes until that render completes.
      queueMicrotask(() => {
        if (this.sourceDebounce.pendingValue === request) this.requestUpdate();
      });
    }
  }

  /**
   * Recheck the request token and owner in every continuation. A new query, adoption or
   * disconnect can supersede the request between steps.
   */
  #runSourceRequest({
    query,
    token,
    owner: ownerWindow,
    source,
  }: ComboboxSourceRequest): void {
    const isCurrent = () =>
      token === this.#sourceToken &&
      source === this.source &&
      (source !== null || this.server) &&
      this.#meetsMinimumQuery(query) &&
      this.#meetsMinimumQuery(this.query) &&
      this.isConnected &&
      this.ownerDocument.defaultView === ownerWindow;
    if (!isCurrent()) return;
    const controller = new ownerWindow.AbortController();
    this.#sourceAbort = controller;
    if (!source) {
      // The server-mode host supplies slotted options. Keep provider event timing.
      void Promise.resolve().then(() => {
        if (isCurrent()) this.emit('lr-options-request', { query, signal: controller.signal });
      });
      return;
    }
    this.sourceLoading = true;
    this.sourceFailed = false;
    // Use a promise callback to catch synchronous throws from the provider.
    Promise.resolve()
      .then(() => {
        if (!isCurrent()) return undefined;
        this.emit('lr-options-request', { query, signal: controller.signal });
        if (!isCurrent()) return undefined;
        return source(query, { signal: controller.signal, limit: MAX_SOURCE_ROWS });
      })
      .then((result) => {
        if (!isCurrent()) return;
        const normalized = normalizeSourceResult(result);
        if (!isCurrent()) return;
        this.#sourceResult = { query, source };
        this.#sourceTotal = normalized.total;
        this.#sourceTruncated = normalized.truncated;
        this.asyncRows = normalized.rows;
        void this.#sanitizeRowHtml(normalized.rows, isCurrent);
        this.sourceFailed = false;
        this.sourceEverSettled = true;
        this.catalog.refreshSelection(normalized.rows);
      })
      .catch((err) => {
        if (!isCurrent()) return;
        this.sourceEverSettled = true;
        this.#sourceResult = { query, source };
        // Either outcome retires the previous query's rows: they never answered this one.
        this.asyncRows = [];
        if (this.rowHtml.size) this.rowHtml = new Map();
        this.#sourceTotal = 0;
        this.#sourceTruncated = false;
        this.activeIndex = -1;
        // Treat a current AbortError as failure. Superseded calls failed isCurrent().
        this.sourceFailed = true;
        this.#sourceErrorAnnouncements.announceAssertive(
          this.localize('comboboxLoadError')
        );
        this.emit('lr-source-error', { error: err, query });
        this.emit('lr-options-error', { error: err, request: { query } });
        if (DEV_DIAGNOSTICS) devWarnOnce('lr-combobox-source-rejected', '<lr-combobox> source() rejected:', err);
      })
      .finally(() => {
        if (token === this.#sourceToken) {
          this.sourceLoading = false;
          this.#normalizeActiveIndex();
        }
      });
  }

  /**
   * Check request generation and row identity after each await. On sanitizer failure, retain
   * plain labels and announce the localized fallback once.
   */
  async #sanitizeRowHtml(rows: readonly ComboboxSourceRow[], isCurrent: () => boolean): Promise<void> {
    this.rowHtml = new Map();
    const pending = rows.filter((row) => row.html !== undefined);
    if (pending.length === 0) {
      this.rowHtmlUnavailable = false;
      return;
    }
    const isStale = () => !isCurrent() || this.asyncRows !== rows;
    let next: Map<ComboboxSourceRow, string> | null = null;
    try {
      const result = await sanitizeComboboxOptionHtml(pending, this.ownerDocument, isStale);
      if (result === 'stale') return;
      next = result;
    } catch {
      next = null;
    }
    if (isStale()) return;
    if (next) {
      this.rowHtml = next;
      this.rowHtmlUnavailable = false;
      return;
    }
    if (!this.rowHtmlUnavailable)
      this.#sourceErrorAnnouncements.announcePolite(this.localize('comboboxRichContentUnavailable'));
    this.rowHtmlUnavailable = true;
  }

  /** Detach before aborting so synchronous abort listeners see settled state. */
  #detachSourceRequest(): AbortController | undefined {
    // Cancel without disposing so a reconnected element can still debounce.
    this.sourceDebounce.cancel();
    const abort = this.#sourceAbort;
    this.#sourceAbort = undefined;
    this.#sourceToken++;
    return abort;
  }

  #onInputBlur = (event: FocusEvent): void => {
    // Disabling the native input can force a blur during a Lit update. Marking interaction there
    // would reenter the update.
    if (!isLiveDisabled(this)) this.touched = true;
    // Match native user-invalid timing as soon as focus leaves.
    this.#syncCustomStates();
    this.listbox.onComboFocusOut(event);
    relayNativeEvent(this, event);
  };

  #onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || shouldIgnoreNavigationKey(e) || this.#interactionBarred) return;
    // Shift+Arrow/Home/End extend the text selection of the filter input; they are not listbox moves.
    if (e.shiftKey && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const navigable = ['ArrowDown', 'ArrowUp', 'Enter', 'Home', 'End'].includes(e.key)
      ? this.#navigable
      : [];
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        if (!this.#meetsMinimumQuery(this.open ? this.query : this.#openingQuery)) return;
        e.preventDefault();
        if (!this.open) {
          // Open first because free-text mode restores its committed query.
          void this.show();
          const opened = this.#navigable;
          const selected = new Set(this.catalog.committed);
          // Free-text mode commits a label, not an option value.
          this.activeIndex = opened.findIndex(row => selected.has(this.catalog.commitsText ? row.label : row.value));
          return;
        }
        if (e.key === 'ArrowDown') {
          this.activeIndex = Math.min(navigable.length - 1, this.activeIndex + 1);
          break;
        }
        this.activeIndex = navigable.length ? Math.max(0, this.activeIndex - 1) : -1;
        break;
      case 'Enter': {
        const activeRow = navigable[this.activeIndex];
        if (this.open && activeRow) {
          e.preventDefault();
          this.#pickRow(activeRow);
          break;
        }
        if (this.catalog.commitsText && this.#textEdited) {
          const wasOpen = this.open;
          this.#commitText(this.query);
          if (wasOpen) {
            e.preventDefault();
            break;
          }
        }
        const create = this.open && this.allowCreate && navigable.find(row => row.createInput)?.createInput;
        if (create) {
          e.preventDefault();
          this.#createOption(create);
          break;
        }
        if (
          this.open &&
          this.allowCustomValue &&
          !this.multiple &&
          this.query.trim()
        ) {
          e.preventDefault();
          this.#commitCustomValue(this.query.trim());
          break;
        }
        // The shadow input has no form owner, so forward implicit submission explicitly.
        submitOnEnter(this, e);
        break;
      }
      case 'Escape':
        if (
          this.open &&
          (!this.listbox.overlay?.isActive() || this.listbox.overlay.isTopmost())
        ) {
          e.preventDefault();
          void this.hide();
        }
        break;
      case 'Home':
      case 'End':
        if (this.open) {
          e.preventDefault();
          this.activeIndex = e.key === 'Home' && navigable.length ? 0 : navigable.length - 1;
        }
        break;
      case 'Backspace':
        if (this.multiple && !this.query && this.catalog.selected.length) {
          this.#removeValueAt(this.catalog.selected.length - 1);
        }
        break;
    }
  };

  #onListboxClick = (e: MouseEvent): void => {
    if (this.#hidesStaleSourceResults && (!this.open || this.#sourceRowsAreStale || this.#pending)) return;
    const origin = e.target as Node | null;
    const optionEl = (isElementNode(origin) ? origin : origin?.parentElement)?.closest<HTMLElement>(
      '[part="option"]'
    ) ?? null;
    const row = this.#clickRows[Number(optionEl?.dataset['index'])];
    if (row) this.#pickRow(row);
  };

  private statusText(
    key: string,
    override: string | undefined,
    values?: Record<string, string | number>
  ): string {
    if (override == null) return this.localize(key, undefined, values);
    if (values === undefined) return override;
    return override.replace(/\{(\w+)\}/g, (match, name: string) => {
      const value = values[name];
      return typeof value === 'string' || typeof value === 'number' ? String(value) : match;
    });
  }

  override render(): TemplateResult {
    const { rows, overflow } = this.listboxRendered ? this.#renderedRows : { rows: [], overflow: 0 };
    this.#clickRows = rows;
    const navigable = this.catalog.navigableRows(rows);
    const active = navigable[this.activeIndex];
    const activeId = active ? `${this.#listId}-opt-${rows.indexOf(active)}` : '';

    const shownTags = this.multiple
      ? this.catalog.selected.slice(0, this.maxOptionsVisible)
      : [];
    const extra = this.multiple ? this.catalog.selected.length - shownTags.length : 0;
    const hasValue = this.catalog.selected.length > 0;
    // Flag unknown labels only when visible. Multiple mode marks individual chips.
    const singleValueUnknown =
      !this.multiple &&
      !this.open &&
      !this.#explicitInputValue &&
      hasValue &&
      this.catalog.isUnknownValue(this.catalog.selected[0]!);
    // Show clear for a visible filter even with no selection. Ignore hidden drafts.
    const hasVisibleQuery = this.query !== '' && (this.open || this.multiple);
    const supporting = formControlSupportingState({
      presence: this.slotPresence, idPrefix: 'combobox', hint: this.hint,
      errorText: this.errorText, withHint: this.withHint, helpText: this.helpText,
    });
    const hasLabel =
      this.withLabel || this.slotPresence.has('label') || (this.label ?? '').length > 0;
    const describedBy = this.#localDescriptionIds = [
      this.multiple && hasValue ? 'combobox-value' : '',
      supporting.describedBy,
    ]
      .filter(Boolean)
      .join(' ');
    const invalid =
      supporting.hasError ||
      (!this.#barredFromValidation && this.touched && !this.internals.validity.valid);
    const pending = this.#pending;
    const sourceErrorShown = this.#sourceErrorShown;
    const showLoadingRow = pending && rows.length === 0;
    this.#loadingRowShown = this.listboxRendered && this.open && showLoadingRow;

    return html`
      <div part="form-control">
        <label
          part="form-control-label"
          for=${this.#inputId}
          ?hidden=${!hasLabel}
        >
          <span part="label">${this.label}<slot name="label"></slot></span>
        </label>
        <div
          part="combobox"
          @mousedown=${this.listbox.onComboMouseDown}
          @focusout=${this.listbox.onComboFocusOut}
        >
          <span part="form-control-input" class="control-contents">
            <span part="start" ?hidden=${!this.slotPresence.has('start')}>
              <slot name="start"></slot>
            </span>
            <div part="tags">
              ${shownTags.map((value, index) => renderComboboxTag(this.catalog, value, index, this.#removeValueAt, this.listbox.focusInputSilently))}
              ${extra > 0
                ? html`<span part="tag tag-overflow" aria-hidden="true"
                    >${this.localize('comboboxSelectedOverflow', undefined, {
                      n: getNumberFormat(this.effectiveLocale).format(extra),
                    })}</span
                  >`
                : ''}
            </div>
            ${this.multiple && hasValue
              ? html`<span id="combobox-value" class="sr-only"
                  >${this.catalog.selectedLabels}</span
                >`
              : ''}
            <input
              id=${this.#inputId}
              part="combobox-input"
              dir=${this.#displayValue ? 'auto' : nothing}
              role="combobox"
              aria-label=${hostAriaLabel(this) ??
              (hasLabel
                ? nothing
                : this.placeholder || this.localize('comboboxLabel'))}
              aria-describedby=${describedBy || nothing}
              aria-expanded=${this.open ? 'true' : 'false'}
              aria-controls=${this.#listId}
              aria-haspopup=${sourceErrorShown ? 'dialog' : nothing}
              aria-activedescendant=${activeId || nothing}
              aria-autocomplete="list"
              aria-required=${this.required ? 'true' : 'false'}
              aria-invalid=${invalid ? 'true' : 'false'}
              autocomplete=${this.autocomplete || nothing}
              inputmode=${this.inputMode || nothing}
              enterkeyhint=${this.enterKeyHint || nothing}
              spellcheck=${this.spellcheck}
              autocapitalize=${this.autocapitalize || nothing}
              autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
              .value=${live(this.#displayValue)}
              placeholder=${hasValue && !this.multiple ? '' : this.placeholder}
              ?disabled=${this.effectiveDisabled}
              ?readonly=${this.readonly}
              ?data-unknown-value=${singleValueUnknown}
              @input=${this.#onInput}
              @keydown=${this.#onKeyDown}
              @focus=${this.listbox.onInputFocus}
              @blur=${this.#onInputBlur}
            />
            ${singleValueUnknown
              ? html`<span part="unknown-value">${this.localize('notInCatalog')}</span>`
              : ''}
            ${(this.clearable || this.withClear) &&
            (hasValue || hasVisibleQuery)
              ? html`<span class="clear-action"><button
                  part="clear-button"
                  type="button"
                  ?disabled=${this.effectiveDisabled || this.readonly}
                  aria-label=${this.localize('clear')}
                  @mousedown=${(e: MouseEvent) => e.preventDefault()}
                  @click=${(e: Event) => {
                    e.stopPropagation();
                    const retainsFocus = captureFocusContinuity(this);
                    if (!this.#clear() && !retainsFocus()) return;
                    // Clearing can remove this focused button; return focus without reopening
                    // a listbox that was already closed.
                    this.listbox.focusInputSilently();
                  }}
                >
                  <span aria-hidden="true" inert
                    ><slot name="clear-icon">${closeIcon()}</slot></span
                  >
                </button></span>`
              : ''}
            ${pending && !this.#loadingRowShown
              ? html`<span part="spinner" aria-hidden="true" inert>${spinnerIcon()}</span>`
              : ''}
            <span part="end" ?hidden=${!this.slotPresence.has('end')}>
              <slot name="end"></slot>
            </span>
            <span part="expand-icon" aria-hidden="true" inert
              ><slot name="expand-icon">${chevronIcon()}</slot></span
            >
          </span>
        </div>
        <div
          part="listbox"
          ?hidden=${this.listboxHidden}
          ?data-positioned=${this.listboxPositioned}
          id=${this.#listId}
          role=${sourceErrorShown ? 'dialog' : 'listbox'}
          aria-busy=${String(this.#hidesStaleSourceResults && pending)}
          aria-label=${sourceErrorShown ? this.localize('comboboxLoadError') : nothing}
          aria-multiselectable=${sourceErrorShown
            ? nothing
            : this.multiple
            ? 'true'
            : 'false'}
          @mousedown=${this.listbox.onListboxMouseDown}
          @focusout=${this.listbox.onListboxFocusOut}
          @click=${this.#onListboxClick}
        >
          <span class="glass-scroll-layer" aria-hidden="true"></span>
          ${!this.listboxRendered
            ? nothing
            : showLoadingRow
            ? html`<div class="loading" part="status loading" role="option" aria-selected="false" aria-disabled="true"
                ><slot name="loading">${this.statusText('loading', this.loadingText)}</slot></div
              >`
            : sourceErrorShown
            ? html`<div class="source-error" part="source-error-row" role="presentation">
                ${renderDataState(
                  this,
                  {
                    loading: false,
                    error: true,
                    empty: false,
                    // Retain the combobox’s own localized error copy.
                    errorHeading: this.localize('comboboxLoadError'),
                    compact: true,
                    // Keep document-outline headings out of the listbox.
                    headingLevel: 'none',
                    onRetry: () => this.listbox.retrySource(),
                    emitRetryRequest: (detail, init: { cancelable: true }) => this.emit('lr-retry-request', detail, init),
                    // Reserve the error slot for validation. See `slotNames`.
                    slotNames: { error: 'source-error' },
                  },
                  { error: 'source-error' },
                  'lr-retry-request'
                )}
              </div>`
            : rows.length === 0
            ? this.query === ''
              ? html`<div class="empty" part="status empty" role="option" aria-selected="false" aria-disabled="true"
                  ><slot name="empty">${this.statusText('noMatches', this.emptyText)}</slot></div
                >`
              : html`<div class="empty" part="status no-results" role="option" aria-selected="false" aria-disabled="true"
                  ><slot name="no-results">${this.statusText('noMatches', this.emptyText)}</slot></div
                >`
            : html`${renderComboboxRows(this.catalog, this.#listId, this.rowHtml, rows, activeId)}
              ${overflow > 0
                ? html`<div part="option-overflow">${this.statusText(
                      'comboboxOverflow',
                      this.overflowText,
                      {
                        n: getNumberFormat(this.effectiveLocale).format(overflow),
                      }
                    )}</div>`
                : ''}
              ${this.rowHtmlUnavailable && rows.some((row) => row.html !== undefined)
                ? html`<div part="option-html-fallback">${this.localize('comboboxRichContentUnavailable')}</div>`
                : ''}`}
        </div>
        ${renderFormControlHintError({
          ...supporting, idPrefix: 'combobox', hint: this.hint || this.helpText,
          errorText: this.slotPresence.has('error') ? '' : this.errorText, helpTextSlot: true,
        })}
      </div>
      <slot
        @slotchange=${this.catalog.collectOptions}
        @lr-option-change=${this.catalog.onOptionChange}
        hidden
      ></slot>
    `;
  }
}

installNativeInputModeAliases(LyraCombobox.prototype);

declare global {
  interface HTMLElementTagNameMap {
    'lr-combobox': LyraCombobox;
  }
}
