import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { tag } from '../../../internal/prefix.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import type { LyraDateRangePreset } from '../../forms/date-picker/date-picker.class.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { collectFocusableElements } from '../../../internal/focus-navigation.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { DebounceController } from '../../../internal/debounce-controller.js';
import { literalSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { BUILDER_CHILD_EVENTS, BUILDER_CHILD_FOCUS_EVENTS, containShadowChildEvent } from '../../../internal/child-event-containment.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { styles } from './filter-bar.styles.js';
import {
  EMPTY_FILTERS,
  snapshotFilterDefinitions,
} from './filter-bar-snapshot.js';
import {
  cloneFilterValue,
  computeResetValue,
  defineFilterValueEntry,
  EMPTY_VALUE,
  admittedDefault,
  filterValueEqualsDefault,
  formatFilterDisplayValue,
  isChoiceDefinition,
  isFilterValueEmpty,
  isUsableCustomControl,
  normalizeFilterValue,
  ownFieldValue,
  sameFieldValue,
  valueForFilter,
  type LyraFilterBarControlDefinition,
} from './filter-bar-value.js';
import {
  focusStaysInside,
  renderActiveFilterChipContent,
  renderCheckboxMenu as renderCheckboxMenuControl,
  renderFilterControl,
  SAFE_FILTER_ID_PART,
  type FilterBarControlHost,
} from './filter-bar-controls.js';
import type {
  LyraFilterBarFieldValue,
  LyraFilterBarActiveFiltersDisplay,
  LyraFilterBarCheckboxMenuDefinition,
  LyraFilterBarTextDefinition,
  LyraFilterBarCustomDefinition,
  LyraFilterBarFilterDefinition,
  LyraFilterBarValue,
  LyraFilterBarValueFor,
  LyraFilterBarInputDetail,
  LyraFilterBarValidityDetail,
  LyraFilterBarResetDetail,
} from './filter-bar-types.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_filterBarActiveFilters, LYRA_DEFAULT_filterBarReset } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_retrievalFilterChipLabel } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraFilterBarControlType,
  LyraFilterBarOption,
  LyraFilterBarFieldValue,
  LyraFilterBarCustomControlAdapter,
  LyraFilterBarCustomControlContext,
  LyraFilterBarCustomControl,
  LyraFilterBarLabelVisibility,
  LyraFilterBarActiveFiltersDisplay,
  LyraFilterBarSelectDefinition,
  LyraFilterBarCheckboxMenuDefinition,
  LyraFilterBarComboboxDefinition,
  LyraFilterBarTextDefinition,
  LyraFilterBarDateDefinition,
  LyraFilterBarDateRangeDefinition,
  LyraFilterBarCustomDefinition,
  LyraFilterBarChipDefinition,
  LyraFilterBarFilterDefinition,
  LyraFilterBarValue,
  LyraFilterBarDefinitionValue,
  LyraFilterBarValueFor,
  LyraFilterBarInputDetail,
  LyraFilterBarValidityDetail,
  LyraFilterBarResetDetail,
} from './filter-bar-types.js';
// Composed controls render by tag name to keep this class module free of registration side effects.

export interface LyraFilterBarEventMap<
  Defs extends readonly LyraFilterBarFilterDefinition[] = readonly LyraFilterBarFilterDefinition[],
> {
  'lr-input': CustomEvent<LyraFilterBarInputDetail<Defs>>;
  'lr-validity-change': CustomEvent<LyraEventDetailSnapshot<LyraFilterBarValidityDetail>>;
  'lr-reset': CustomEvent<LyraFilterBarResetDetail<Defs>>;
}

/**
 * Stable per-event aliases, so a host can name one event's type without restating the detail
 * schema (or re-deriving it from `LyraFilterBarEventMap`). Each narrows with the same `Defs`
 * parameter the component does: `LyraFilterBarInputEvent<typeof FILTERS>`'s `detail.value.status`
 * follows that `filterId`'s own definition.
 */
export type LyraFilterBarInputEvent<
  Defs extends readonly LyraFilterBarFilterDefinition[] = readonly LyraFilterBarFilterDefinition[],
> = LyraFilterBarEventMap<Defs>['lr-input'];
export type LyraFilterBarResetEvent<
  Defs extends readonly LyraFilterBarFilterDefinition[] = readonly LyraFilterBarFilterDefinition[],
> = LyraFilterBarEventMap<Defs>['lr-reset'];

const ACTIVE_FILTERS_DISPLAY = literalSetConverter<LyraFilterBarActiveFiltersDisplay>(
  ['all', 'changed', 'hidden'],
  'all',
);
// Native input/change keep bubbling out of the bar: that is its documented contract.
const CONTAINED_CONTROL_EVENTS = [
  ...BUILDER_CHILD_EVENTS.filter(type => type.startsWith('lr-')),
  ...BUILDER_CHILD_FOCUS_EVENTS,
  'lr-change-request', 'lr-create', 'lr-retry-request', 'lr-source-error',
  'lr-menu-item-change-request', 'lr-overflow-toggle',
];

/**
 * `<lr-filter-bar>` — a row of dashboard filters, each declared by the host (`filters`) rather
 * than invented by this component: every filter composes an existing Lyra input --
 * `<lr-select>`/`<lr-combobox>` for closed choice sets, `<lr-date-input>` (single or `mode="range"`)
 * for dates, `<lr-input>` for a free-text query -- plus a `<lr-chip-group>` of removable
 * `<lr-chip>`s summarizing the currently-active filters (which filters that row admits is
 * `activeFiltersDisplay`'s own contract; removing a chip always clears that filter, regardless of
 * which chips the row is currently showing), an `<lr-button>` that resets every filter, and (while
 * `loading`) an `<lr-spinner>` status indicator.
 *
 * A `'text'` filter is the one control that is *not* a fully controlled `.value=` binding: a text
 * field re-rendered from `value` mid-typing would push a stale value back into the field and drop
 * the caret to the end, so the field owns its own value while the user types and an external
 * `value` write is synced back in only once no edit is in flight (see `syncTextControls()`). Its
 * optional per-filter `debounce` (ms) is the only behaviour this component adds on top of the
 * composed control itself -- flushed by that field's own `change`/blur, cancelled by `reset()`, a
 * chip removal, and `disconnectedCallback`, so a stale keystroke can never overwrite a reset or
 * fire after teardown. A `'combobox'` filter may declare the same `debounce`, coalescing a burst
 * of rapid picks into one delayed commit; unlike `'text'` its `.value=` binding stays fully
 * controlled, rendering the pending selection in place of the last-committed `value` for as long
 * as the commit is delayed. A `'custom'` definition may declare the same `debounce` too, applied to
 * whatever its adapter's `valueFromEvent` reads off `context.onValueChange`/`onInput`/`onChange`,
 * with identical flush-on-`context.onFocusout` and cancel-on-`reset()`/chip-removal/disconnect
 * semantics. Every built-in (non-`'custom'`) type also accepts optional
 * `size`/`icon`/`labelVisibility`, and every one whose composed control ships a clear action also
 * accepts `clearable` -- forwarded verbatim to that control's own same-named property (`icon` into
 * its `start` slot exactly like `LyraFilterBarOption.icon`; `clearable` reaching
 * `<lr-date-input>` under its `with-clear` spelling). `'text'` adds `inputType`, `'combobox'` adds
 * `emptyText`, and an option may carry `searchText` -- which only `<lr-combobox>` reads, since
 * `<lr-select>`'s type-ahead matches on the option label alone. `labelVisibility: 'hidden'` routes `label` to
 * the composed control's own `aria-label` and, with no declared `placeholder`, to its placeholder,
 * so a compact toolbar row still names every field. Every one of these is optional and defaults to
 * that composed control's own default.
 *
 * A `'checkbox-menu'` filter is the one built-in type whose composed control is not a field:
 * `<lr-dropdown>` plus one `<lr-dropdown-item type="checkbox">` per option, behind a single
 * toolbar trigger that carries the label as its own text (no stacked label above it) and a menu
 * that stays open across toggles. Its value is a `string[]`, identical to a `'combobox'` with
 * `multiple`, so the two are interchangeable everywhere the bar's own bookkeeping is concerned --
 * choose between them on interaction, not on data shape. Because its trigger is a button rather
 * than a field, it deliberately renders no required marker and sets no `aria-invalid`: the
 * library's shared `formControlRequiredMarker` has no selector that matches a button trigger's
 * label, and `<lr-button>` does not forward a host `aria-invalid` onto the element that owns the
 * button role, so writing one would be silently inert. A revealed `required` error still reaches
 * assistive technology, as a screen-reader-only run inside the trigger's accessible name.
 *
 * A `'chip'` filter is the one type that composes no control at all. Its value is owned by a widget
 * elsewhere on the page -- a calendar heatmap cell, a map selection, a chart brush -- so the bar
 * renders no field for it and it claims no toolbar cell (no `field` wrapper, and therefore no blank
 * column where an empty one's validation spacer would otherwise reserve a row of height). It is a
 * filter in every other sense: it lives in `value` under its own `filterId`, rides every
 * `lr-input`/`lr-reset` detail, counts toward `hasActiveFilters` and `invalidFilterIds`, renders a
 * removable active-filter chip subject to `activeFiltersDisplay`, and is cleared by a chip removal
 * and by `reset()` alongside every other filter. Its chip text comes from an optional
 * `formatValue(value, locale)` receiving `effectiveLocale` -- the same locale every built-in type's
 * own chip formatting and a custom adapter's `formatValue` already receive; omitted, a string array
 * formats as a localized conjunction list and anything else renders `String(value)` verbatim, never
 * through the date branch that would reformat an ISO day or mangle a value containing a slash.
 * `clearValue` (default `''`) is what a chip removal writes; a domain sentinel must be paired with
 * `isEmpty`, exactly as a custom adapter's own `clearValue`/`isEmpty` are. Its inherited
 * `placeholder` is inert (there is no field to place it in), as it already is for `'custom'`, and
 * its inherited `required` is honoured in bookkeeping only: a required-but-empty chip filter joins
 * `invalidFilterIds`/`checkValidity()`/`lr-validity-change` but renders no inline error, since this
 * component renders no element of its own on which one could appear.
 *
 * Controlled, like every other Lyra data component: `value` is a plain, JSON-serializable object
 * (`LyraFilterBarValue`) the host reads/writes directly -- this component never touches
 * `location`/`history`/storage itself, so turning `value` into (and back out of) a URL
 * querystring or an app state store is entirely the host's own concern. Every edit -- picking an
 * option, committing a date, removing an active-filter chip, or clicking reset -- goes through
 * the same `setFilterValue()` path and emits a single `lr-input` carrying the *full* resulting
 * `value`, not just the changed filter's own value, mirroring `<lr-tool-param-form>`'s identical
 * "always the whole object" event contract. A composed control's own `lr-input`/`lr-change`
 * aliases, `focus`/`blur`, picker requests, and popup lifecycle events stay inside this wrapper. Native-style
 * `input`/`change` events retain their normal bubbling path. Date/date-range chip labels localize only
 * round-trip-valid ISO `YYYY-MM-DD` segments, including literal four-digit years `0000`-`0099`.
 * Impossible dates, malformed values, and a range with either invalid endpoint remain verbatim so
 * display never invents a normalized day. A `'date-range'` filter may also declare `presets`,
 * forwarded to its composed `<lr-date-input>` exactly like `min`/`max`; the entry that produced a
 * commit rides that edit's own `lr-input` as `appliedPreset`, so a bar whose values round-trip
 * through a query string can persist which range is active rather than the pair it froze to.
 *
 * Validation is scoped to each filter definition's own `required` flag: `invalidFilterIds`/
 * `checkValidity()` are always live (plain getters over `filters`/`value`, not cached), and
 * `reportValidity()` additionally reveals every currently-invalid filter's inline error (rendered
 * by that filter's own composed control, via its `errorText`/`required` props -- this component
 * never renders a second, duplicate label/hint/error chrome of its own around an already-chromed
 * control) the same way a blur naturally would. `lr-validity-change` fires whenever the computed
 * `{ valid, invalidFilterIds }` actually changes.
 *
 * Deliberately not form-associated: a dashboard filter bar's state is not a submitted form field,
 * and every value it holds already round-trips through `value` directly -- see `disabled` below,
 * a plain property with no `<fieldset disabled>` cascade, for the same reason.
 *
 * The composed reset action stays on `lr-button`'s default `m` size tier, matching the default
 * select/combobox/input/date field height beside it instead of introducing a shorter action row.
 * The active-filter row and its composed chip group also zero every nested flex auto minimum, so
 * an unbroken localized value stays inside a narrow allocation and the chip's own label ellipsis
 * remains the overflow owner in both writing directions.
 *
 * @customElement lr-filter-bar
 * @event lr-input - A filter's value changed (including a chip removal or `reset()`).
 *   `detail: { value, filterId, appliedPreset }` -- `value` is always the complete object;
 *   `filterId` is the one filter that changed, or `undefined` for a `reset()`; `appliedPreset` is
 *   the `'date-range'` quick-range entry that produced this commit, and `undefined` everywhere
 *   else (another filter type, or a range picked/typed by hand).
 * @event lr-validity-change - The computed `{ valid, invalidFilterIds }` changed.
 * @event lr-reset - `reset()` ran (via the reset button or a direct call). `detail: { value }`.
 * @slot end - Extra host-supplied controls rendered inside `controls`, grouped with the reset button
 *   (for example, a "Save search" or "Export" action) -- this component renders no default
 *   content into it. The end actions and Reset wrap together and sit on the same bottom edge as the
 *   field frames (the wrapper reserves the same trailing validation spacer).
 * @csspart base - The root `role="group"` wrapper.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart controls - The row holding every filter control, the `end` slot, the reset button, and
 *   the loading status.
 * @csspart field - The wrapper around one filter's composed control and its validation spacer;
 *   its flex-basis is `--lr-filter-bar-field-basis`. Also carries a second, per-filter token,
 *   `field-<filterId>` (for example `part="field field-status"`), so a consumer can target one
 *   field's own wrapper -- `lr-filter-bar::part(field-status) { flex: 2 1 20rem; }` -- and set any
 *   layout property, not just width, without affecting `::part(field)` rules that still match
 *   every field. The `field-<filterId>` token is omitted (the wrapper renders `part="field"`
 *   alone) when `filterId` is not a plain CSS ident (ASCII letters/digits/`-`/`_`, starting with a
 *   letter) -- `part` is a space-separated token list like `class`, so an id containing whitespace
 *   would otherwise silently fabricate an unrelated second token (including, in the worst case,
 *   one colliding with a real part name like `active-filters`). A `'chip'` filter renders no
 *   `field` wrapper at all, so neither `::part(field)` nor `::part(field-<filterId>)` ever matches
 *   one -- its only rendered surface is its active-filter `chip`.
 * @csspart end - Wrapper around the `end` slot; hidden while nothing is slotted.
 * @csspart filter-control - One filter's composed built-in control, or the wrapper around a
 *   custom renderer's control (and around a `'checkbox-menu'`'s dropdown plus its error line).
 * @csspart filter-control-label - A built-in control's label element. On a `'checkbox-menu'` this
 *   is the trigger button's own label text rather than a stacked label above the control, and it
 *   is visually hidden (never removed) under `labelVisibility: 'hidden'` -- except in the one case
 *   where the trigger's selection summary already IS the label (hidden routing, no declared
 *   `placeholder`, nothing selected), where it is omitted rather than naming the button twice.
 *   Under `labelVisibility: 'auto'` this component clips the same element itself once the bar's own
 *   allocation drops below `30rem`, and leaves it untouched above that -- so a consumer rule
 *   targeting this part sees a visible element at a wide allocation and a hairline, still-named one
 *   at a narrow one.
 * @csspart filter-control-label-group - A `'checkbox-menu'` trigger's composed `<lr-button>`'s own
 *   label wrapper: the flex row laying out `filter-control-label` and `filter-control-input`
 *   beside each other and, with `with-caret`, growing to fill the stretched trigger so its content
 *   starts at the leading edge instead of centring. No other filter type renders this part -- every
 *   other type's label and input are two independent elements with no shared wrapper of their own.
 * @csspart filter-control-field - A built-in control's field frame: select trigger, combobox
 *   container, text/date input wrapper, or a `'checkbox-menu'` trigger button's own frame (the
 *   element inside `<lr-button>` that draws the border, background and radius -- not the
 *   chrome-less button host).
 * @csspart filter-control-input - A built-in control's display or editable input, or a
 *   `'checkbox-menu'` trigger's selection summary.
 * @csspart filter-control-start - A built-in control's start adornment wrapper, including a
 *   `'checkbox-menu'` trigger button's own.
 * @csspart filter-control-end - A built-in control's end adornment wrapper.
 * @csspart filter-control-listbox - A select or combobox options popover, or a
 *   `'checkbox-menu'`'s popup surface.
 * @csspart filter-control-option - A select or combobox option row, or a `'checkbox-menu'`'s
 *   `role="menuitemcheckbox"` row.
 * @csspart filter-control-tags - A combobox's multi-select tag container.
 * @csspart filter-control-tag - A combobox's individual selected tag. The "+N" overflow indicator
 *   carries both `filter-control-tag` and `filter-control-tag-overflow`.
 * @csspart filter-control-tag-overflow - A combobox's "+N" indicator standing in for the
 *   selections past `max-options-visible`.
 * @csspart filter-control-tag-label - A combobox tag's wrapping/ellipsis-safe label; capped by
 *   that control's own `--tag-max-size`.
 * @csspart filter-control-tag-remove-button - A combobox tag's own remove button.
 * @csspart filter-control-tag-remove-button-base - Compatibility name for the icon wrapper inside
 *   a combobox tag's remove button; the same reach a standalone `lr-combobox`/`lr-select` consumer
 *   already has.
 * @csspart filter-control-clear-button - A built-in control's clear action, when rendered.
 * @csspart filter-control-expand-button - A date input's calendar-popup action.
 * @csspart filter-control-expand-icon - A select, combobox, or date-input expansion icon, or a
 *   `'checkbox-menu'` trigger's own `with-caret` disclosure chevron.
 * @csspart filter-control-popup - A date input's positioned calendar popup.
 * @csspart filter-control-error - A built-in control's validation message. A `'checkbox-menu'`
 *   renders this one itself (its composed dropdown has no error chrome), `aria-hidden` because the
 *   same text also joins the trigger's accessible name -- an idref cannot cross into that button's
 *   own shadow root.
 * @csspart filter-control-hint - A built-in control's hint message.
 * @csspart reset-button - The reset `<lr-button>`.
 * @csspart status - The loading `<lr-spinner>`, only rendered while `loading`.
 * @csspart active-filters - The `role="group"` wrapper around the active-filter chip row, only
 *   rendered while `activeFiltersDisplay` admits at least one currently-active filter (never, for
 *   `'hidden'`).
 * @csspart chips - The `<lr-chip-group>` inside `active-filters`.
 * @csspart chip - One active-filter `<lr-chip>`.
 * @cssprop [--lr-filter-bar-field-basis=var(--lr-size-12rem)] - Flex-basis of each filter's
 *   `field` wrapper, controlling how many fields fit per row before the row wraps.
 * @cssprop [--lr-filter-bar-row-gap=var(--lr-space-s)] - Gap between the controls row and the active-filter row.
 * @cssprop [--lr-filter-bar-gap=var(--lr-space-s)] - Gap between filter fields, the `end` slot,
 *   the reset button, and the loading status in the `controls` row.
 * @cssprop --lr-filter-bar-control-height - One control height for every filter type (select,
 *   combobox, date, text and checkbox-menu) and the reset button, at any `size`. Unset, each
 *   control keeps its own size tier's height.
 * @cssprop --lr-filter-bar-control-font-size - One field font size for every filter type and the
 *   reset button. Unset, each control keeps its own font size. A value set on an ancestor through a
 *   control's own font token still wins over this one.
 * @cssprop --lr-filter-bar-control-start-color - Foreground colour of `[part="filter-control-start"]`
 *   start adornments across built-in filter controls. Unset, field controls keep
 *   `var(--lr-color-text-quiet)` and `'checkbox-menu'` inherits its trigger button's colour.
 * @cssprop [--lr-filter-bar-chip-gap=var(--lr-space-xs)] - Gap between chips in the active-filter
 *   row; unset, falls back to `--lr-chip-group-gap` (`var(--lr-space-xs)`).
 * @cssprop --lr-filter-bar-chip-font-size - Font size of active-filter chips; unset, falls back to
 *   `--lr-chip-font-size` (`var(--lr-font-size-sm)`).
 * @cssprop --lr-filter-bar-chip-padding - Padding shorthand of active-filter chips; unset, falls
 *   back to `--lr-chip-padding-block` / `--lr-chip-padding-inline`.
 * @status stable
 * @since 4.1.0
 */
export class LyraFilterBar<
  Defs extends readonly LyraFilterBarFilterDefinition[] = readonly LyraFilterBarFilterDefinition[],
> extends LyraElement<LyraFilterBarEventMap<Defs>> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    filterBarActiveFilters: LYRA_DEFAULT_filterBarActiveFilters,
    filterBarReset: LYRA_DEFAULT_filterBarReset,
    retrievalFilterChipLabel: LYRA_DEFAULT_retrievalFilterChipLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, srOnly, missingNoticeStyles, styles];
  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-validity-change',
  ]);

  static override properties = {
    filters: { attribute: false, noAccessor: true },
    value: { attribute: false, noAccessor: true },
  };

  /** Accessible-name fallback for the root `role="group"` wrapper when the host has no
   *  `aria-label`, matching `<lr-control-group>`. Attribute presence wins, including an
   *  explicitly empty `aria-label`. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Disables every composed filter control and the reset button. Plain property -- see the
   *  class doc for why this component isn't form-associated / fieldset-cascaded. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Shows the `status` spinner. Purely presentational -- filters stay editable while `loading`,
   *  since a host typically wants a user to keep refining filters while a previous query is
   *  still in flight; only the reset button (which would otherwise race a fresh, unrequeried
   *  reset against an in-flight fetch for the *previous* value) is disabled by it. */
  @property({ type: Boolean, reflect: true }) loading = false;

  /** Which currently-active filters render as removable chips in the row below the fields.
   *  `'all'` (default) shows one chip per filter that is not empty -- including a filter sitting at its own
   *  `defaultValue`, since a declared default is itself a value the filter currently holds.
   *  `'changed'` shows a chip only for a filter whose current value differs from its own
   *  `defaultValue` (see `filterValueEqualsDefault`) -- so a bar whose defaults narrow the view on
   *  load does not claim the user narrowed it, while a filter with no declared `defaultValue`
   *  counts as changed the moment it has any value at all, since there is nothing for it to still
   *  equal. `'hidden'` never renders the row, regardless of any filter's state. Any other value
   *  (a foreign attribute or property value) normalizes to `'all'`, rewriting the reflected
   *  attribute, and removing the attribute restores `'all'`. Removing a chip always clears that
   *  filter -- this property only changes which already-active filters
   *  get a chip in the row, never what removing one does.
   *
   *  In every display mode, reset is available when a filter differs from its default.
   *  In 'all' and 'hidden', an active filter also enables reset at its default. */
  @property({ reflect: true, attribute: 'active-filters-display', converter: ACTIVE_FILTERS_DISPLAY })
  activeFiltersDisplay: LyraFilterBarActiveFiltersDisplay = 'all';

  /** Filters that have been visited (focusout'd) at least once -- gates only the *visual*
   *  inline-error presentation on each composed control, matching every other form control in
   *  this library (`lr-select`/`lr-combobox`/`lr-tool-param-form` all avoid flashing red before
   *  the user has touched anything). */
  @state() private touchedFilters = new Set<string>();

  /** Tracks whether the host-supplied `end` slot carries real content, so its wrapper part can
   *  stay `hidden` (and claim no layout space) while unused. */
  private readonly slotPresence = new SlotPresenceController(this);

  private _filters: readonly LyraFilterBarFilterDefinition[] = EMPTY_FILTERS;
  private _value: LyraFilterBarValue = EMPTY_VALUE;
  /** The last assigned inputs; re-assigning the same reference is a no-op. */
  private filtersInput?: unknown;
  private valueInput?: unknown;
  /** The last value passed to the `value` setter, cloned but NOT yet filtered down to the filter
   *  ids known at that moment. `filters`'s setter re-derives `_value` from this (not from the
   *  already-filtered `_value`) so a `value` assignment landing before its matching `filters`
   *  assignment -- same microtask/script order, or the same Lit template's binding order -- never
   *  permanently drops fields for filters that simply hadn't been declared yet. */
  private rawValue: LyraFilterBarValue = EMPTY_VALUE;
  // Each controller owns one uncommitted edit. Pending text suppresses external
  // sync, while comboboxes render the pending value. Cancel and settle both
  // remove the map entry, including when a schema drops the filter.
  private debounceControllers = new Map<string, DebounceController<LyraFilterBarFieldValue>>();
  private chipFocusGeneration = 0;
  // An undefined initial key ensures the first computed validity is published.
  private lastValidityKey: string | undefined;
  private schemaGeneration = 0;
  private schemaAbortController?: AbortController;

  constructor() {
    super();
    // An accessor has no field initializer, so the documented default is reflected from here.
    this.requestUpdate('activeFiltersDisplay', undefined);
  }

  /** Host-declared filter definitions, rendered in array order. The first 10,000 definitions and
   * nested collection entries are deeply snapshotted and frozen; assign a new array after changing them (the same array is ignored).
   * `null`/`undefined` is treated as an empty array rather than throwing. Choice options require
   * string value/label data fields; malformed entries are omitted independently. Definitions and
   * options are copied from their own enumerable data properties even when they are class instances,
   * and one whose prototype cannot be read (a revoked or trapping Proxy) is omitted. A declared
   * `defaultValue` is normalized like `value` (a foreign default such as `{}`, or one of the wrong
   * shape for the filter such as a list for `'text'`, reads as unset, and non-string array entries
   * are dropped). Custom definitions
   * require a callable renderer and an adapter with a callable `valueFromEvent`. Exceptions thrown by
   * admitted renderers propagate. Because of all this a read returns the admitted definitions as a
   * plain readonly array, not the assigned tuple: find one by its `filterId`.
   *
   * `Defs` narrows this element's `value` to a keyed record typed per `filterId` -- see
   * `LyraFilterBarValueFor`; the unnarrowed default resolves to the published `readonly
   * LyraFilterBarFilterDefinition[]` below, which is why the manifest type is pinned here rather
   * than left to the class's own type parameter.
   * @type {readonly LyraFilterBarFilterDefinition[]} */
  get filters(): readonly LyraFilterBarFilterDefinition[] {
    return this._filters;
  }
  set filters(next: Defs | null | undefined) {
    if (next === this.filtersInput) return;
    this.filtersInput = next;
    const old = this._filters;
    // Widen the unresolved Defs parameter to its constraint, which guarantees the runtime shape.
    const widened = next as readonly LyraFilterBarFilterDefinition[] | null | undefined;
    // Cancel drafts on any schema assignment, even when ids survive with changed semantics.
    this.cancelDebounce();
    this.renewSchemaContext();
    const seen = new Set<string>();
    this._filters = Object.freeze(snapshotFilterDefinitions(widened).filter((definition) => {
      try {
        if (
          !definition ||
          typeof definition.filterId !== 'string' ||
          definition.filterId.length === 0 ||
          definition.filterId !== definition.filterId.trim()
        )
          return false;
        if (typeof definition.label !== 'string' || definition.label.trim().length === 0) return false;
        if (seen.has(definition.filterId)) return false;
        if (isChoiceDefinition(definition) && !Array.isArray(definition.options)) {
          return false;
        }
        if (definition.type === 'custom' && !isUsableCustomControl(definition.custom)) return false;
        seen.add(definition.filterId);
        return true;
      } catch {
        return false;
      }
    }).map((admitted) => {
      // Normalize defaults like current values so reset and active-state detection agree.
      const definition = Object.prototype.hasOwnProperty.call(admitted, 'defaultValue')
        ? Object.freeze({
            ...admitted,
            defaultValue: admittedDefault(admitted),
          }) as LyraFilterBarFilterDefinition
        : admitted;
      const choices = (definition as { options?: unknown }).options;
      if (choices === undefined) return definition;
      // snapshotFilterDefinitions() detached every option into a frozen plain record (dropping one
      // it could not inspect), so these own-property reads run no caller code.
      const options = (Array.isArray(choices) ? choices : []).filter((option) =>
        option !== null && typeof option === 'object'
          && typeof Object.getOwnPropertyDescriptor(option, 'value')?.value === 'string'
          && typeof Object.getOwnPropertyDescriptor(option, 'label')?.value === 'string');
      return Object.freeze({ ...definition, options: Object.freeze(options) });
    }));
    const ids = new Set(this._filters.map((definition) => definition.filterId));
    this.touchedFilters = new Set(
      [...this.touchedFilters].filter((id) => ids.has(id))
    );
    const oldValue = this._value;
    this._value = this.normalizeValue(this.rawValue);
    this.requestUpdate('filters', old);
    if (this._value !== oldValue) this.requestUpdate('value', oldValue);
  }

  /** The current value of every filter -- see the class doc's serialization contract. Reads and
   *  writes clone and freeze the record and each string-array field, bounded to 10,000 keys and
   *  10,000 array entries, so mutations never affect this component's state or a subsequent
   *  `lr-input` detail. Assign a new record after changes (the same record is ignored). `null`/`undefined` writes clear to the canonical
   *  empty record while reads stay non-null, and discard every pending debounced draft, even when
   *  nothing was committed yet or the previous write was `null`/`undefined` too. A record write that changes a filter's committed value
   *  discards that filter's pending debounced draft, so the draft can no longer land later and
   *  overwrite it; a draft whose filter the write leaves unchanged keeps going. After any value
   *  change, each composed select, combobox and date input is re-synced to the committed value, so
   *  an edit the host rejects by writing the previous value back does not stay on screen.
   *
   *  `LyraFilterBarValueFor<Defs>` narrows each key to the value type the matching entry in
   *  `filters` implies (see `LyraFilterBarDefinitionValue`) when this element is typed with a
   *  literal `Defs`; the unnarrowed default resolves to the published record below, which is why
   *  the manifest type is pinned here rather than left to the inferred alias name.
   *  @type {LyraFilterBarValue} */
  get value(): LyraFilterBarValueFor<Defs> {
    return cloneFilterValue(this._value) as LyraFilterBarValueFor<Defs>;
  }
  set value(next: LyraFilterBarValueFor<Defs> | null | undefined) {
    // Repeated nullish writes must still clear pending drafts.
    const clears = next === null || next === undefined;
    if (next === this.valueInput && !(clears && this.debounceControllers.size > 0)) return;
    this.valueInput = next;
    const old = this._value;
    const widened = next as LyraFilterBarValue | null | undefined;
    // The best-effort snapshot serves later schema changes only.
    // Unclonable input must leave current value normalization unaffected.
    try {
      this.rawValue = cloneFilterValue(widened ?? EMPTY_VALUE);
    } catch {
      this.rawValue = EMPTY_VALUE;
    }
    this._value = this.normalizeValue(widened);
    // Discard drafts when an external write changes their
    // committed value. Echoes and unrelated changes preserve them.
    for (const id of [...this.debounceControllers.keys()]) {
      if (clears || !sameFieldValue(ownFieldValue(old, id), ownFieldValue(this._value, id))) this.cancelDebounce(id);
    }
    this.requestUpdate('value', old);
  }

  private renewSchemaContext(): void {
    this.schemaAbortController?.abort();
    // A server renderer's element has no owner document, and may still receive a schema.
    const AbortControllerCtor = this.ownerDocument?.defaultView?.AbortController ?? AbortController;
    this.schemaAbortController = new AbortControllerCtor();
    this.schemaGeneration += 1;
  }

  private get schemaSignal(): AbortSignal {
    if (!this.schemaAbortController) this.renewSchemaContext();
    return this.schemaAbortController!.signal;
  }

  private isEmpty(def: LyraFilterBarFilterDefinition, value: LyraFilterBarFieldValue): boolean {
    return isFilterValueEmpty(def, value);
  }

  private valueFor(def: LyraFilterBarFilterDefinition): LyraFilterBarFieldValue {
    return valueForFilter(this._value, def);
  }

  private normalizeValue(value: LyraFilterBarValue | null | undefined): LyraFilterBarValue {
    return normalizeFilterValue(this._filters, value);
  }

  /** Whether any filter currently has a value -- including one sitting at its own declared
   *  `defaultValue`. Chip visibility is controlled separately by `activeFiltersDisplay`. */
  get hasActiveFilters(): boolean {
    return this._filters.some((def) => !this.isEmpty(def, this.valueFor(def)));
  }

  /** Whether one filter's current value differs from its own declared `defaultValue`, using
   *  `filterValueEqualsDefault` -- the exact equality `activeFiltersDisplay: 'changed'` already
   *  filters its chip row on, not a second comparison.
   *
   *  The `defaultIsSet` guard is what keeps a *pristine* filter out of the changed set: a filter
   *  declaring no meaningful default has nothing to still equal, so "changed" can only mean "holds
   *  a value". Reading that case through the raw equality instead would report a pristine bar as
   *  changed whenever a filter's cleared reading is a non-`undefined` sentinel -- a `'chip'`
   *  definition's own `clearValue` (`''` by default), or a `'custom'` adapter's. */
  private filterIsChanged(def: LyraFilterBarFilterDefinition): boolean {
    const value = this.valueFor(def);
    const defaultValue = def.defaultValue;
    const defaultIsSet =
      defaultValue !== undefined && !this.isEmpty(def, defaultValue);
    return defaultIsSet
      ? !filterValueEqualsDefault(value, defaultValue)
      : !this.isEmpty(def, value);
  }

  /** Whether any filter's value differs from its own declared `defaultValue`. Always live, never
   *  cached, exactly like `invalidFilterIds`.
   *
   *  This is the counterpart to `hasActiveFilters`, not a synonym: a bar whose every filter sits
   *  at a non-empty declared default reads `hasActiveFilters === true` (those defaults are real
   *  values, and each one still renders its own chip under `activeFiltersDisplay: 'all'`) and
   *  `hasChangedFilters === false` -- a bar whose defaults narrow the view on load does not claim
   *  the user narrowed it. A filter with no declared `defaultValue` counts as changed the moment it
   *  holds any value at all, since there is nothing for it to still equal; conversely, clearing a
   *  filter that *does* declare one counts as changed too, because `reset()` would restore it.
   *
   *  It differs from the `'changed'` chip row in exactly that last case: the row only ever
   *  considers filters that currently hold a value, so a cleared-but-defaulted filter shows no
   *  chip while still reading as changed here. */
  get hasChangedFilters(): boolean {
    return this._filters.some((def) => this.filterIsChanged(def));
  }

  /** Filter ids currently failing their own `required` check -- a filter is invalid only when
   *  `required` is set and its value is unset (see `isEmpty`). Always live, never cached. */
  get invalidFilterIds(): readonly string[] {
    return Object.freeze(this._filters
      .filter((def) => def.required && this.isEmpty(def, this.valueFor(def)))
      .map((def) => def.filterId));
  }

  /** Whether every `required` filter currently has a value. Never reveals inline errors on its
   *  own -- see `reportValidity()`. */
  checkValidity(): boolean {
    return this.invalidFilterIds.length === 0;
  }

  /** Like `checkValidity()`, but also marks every currently-invalid filter as touched so its
   *  inline error becomes visible immediately -- the hook a consumer's own "Apply"/search action
   *  should call right before acting, mirroring `<lr-tool-param-form>`'s identical method. */
  reportValidity(): boolean {
    const invalid = this.invalidFilterIds;
    if (invalid.length)
      this.touchedFilters = new Set([...this.touchedFilters, ...invalid]);
    return invalid.length === 0;
  }

  /** Resets every filter to its own `defaultValue` (or unset, if it declared none), clears
   *  touched state, and emits both `lr-input` (the standard "value changed" event, so a listener
   *  that only listens for that still observes the reset) and `lr-reset` -- mirrors
   *  `<lr-combobox>`'s own `clear()`, which likewise emits its standard value events *plus* a
   *  dedicated `lr-clear`. */
  reset(): void {
    if (this.disabled) return;
    // Cancel pending drafts before reset to prevent a delayed overwrite.
    this.cancelDebounce();
    this.touchedFilters = new Set();
    // Widen Defs to its constraint to resolve the conditional detail type.
    const self = this as unknown as LyraFilterBar;
    self.value = self.resetValue;
    self.emit('lr-input', Object.freeze({
      value: self.value,
      filterId: undefined,
      appliedPreset: undefined,
    }));
    self.emit('lr-reset', Object.freeze({ value: self.value }));
  }

  private get resetValue(): LyraFilterBarValue {
    return computeResetValue(this._filters);
  }

  private setFilterValue(
    id: string,
    value: LyraFilterBarFieldValue,
    appliedPreset?: LyraDateRangePreset,
  ): void {
    const definition = this._filters.find((candidate) => candidate.filterId === id);
    if (this.disabled || !definition) return;
    // Object spread uses own-data-property creation, so existing special ids remain own entries.
    const next: Record<string, LyraFilterBarFieldValue> = { ...this._value };
    if (this.isEmpty(definition, value)) delete next[id];
    else defineFilterValueEntry(next, id, value);
    const self = this as unknown as LyraFilterBar;
    self.value = next;
    self.emit('lr-input', Object.freeze({
      value: self.value,
      filterId: id,
      appliedPreset,
    }));
  }

  /** Whether a callback handed to a custom renderer still belongs to the current schema. */
  private isCurrentCustomContext(definition: LyraFilterBarCustomDefinition, generation: number): boolean {
    return generation === this.schemaGeneration &&
      !this.schemaSignal.aborted &&
      this.isConnected &&
      this._filters.includes(definition);
  }

  private setCustomContextValue(
    definition: LyraFilterBarCustomDefinition,
    generation: number,
    value: LyraFilterBarFieldValue,
    supersedePending = false,
  ): void {
    if (!this.isCurrentCustomContext(definition, generation)) return;
    // A newer direct edit supersedes any queued draft.
    if (supersedePending) this.cancelDebounce(definition.filterId);
    this.setFilterValue(definition.filterId, value);
  }

  private markTouched(id: string): void {
    if (this.disabled || this.touchedFilters.has(id)) return;
    // Skip touch state for controls removed by the current schema.
    if (!this._filters.some((def) => def.filterId === id)) return;
    this.touchedFilters = new Set(this.touchedFilters).add(id);
  }

  /** Whether `delay` is a real, positive debounce -- non-finite/zero/negative means "no debounce"
   *  rather than scheduling a timer that would never behave sensibly. Shared by `'text'` and
   *  `'combobox'`. */
  private isDebounced(delay: number | undefined): delay is number {
    return typeof delay === 'number' && Number.isFinite(delay) && delay > 0;
  }

  /** Parks `value` under `id` and (re)starts its commit timer -- the shared mechanics behind
   *  `'text'`'s per-keystroke debounce, `'combobox'`'s per-selection-change debounce, and
   *  `'custom'`'s optional debounce. `commit` defaults to the built-in types' unconditional
   *  `setFilterValue(id, pending)`; `'custom'` overrides it with `setCustomContextValue`'s extra
   *  schema-generation/abort/connected guard, since -- unlike a built-in control -- a custom
   *  renderer's closures can otherwise outlive the schema that created them. */
  private scheduleDebounce(
    id: string,
    value: LyraFilterBarFieldValue,
    delay: number,
    commit: (pending: LyraFilterBarFieldValue) => void = (pending) =>
      this.setFilterValue(id, pending),
  ): void {
    let controller = this.debounceControllers.get(id);
    if (!controller) {
      const created: DebounceController<LyraFilterBarFieldValue> =
        new DebounceController<LyraFilterBarFieldValue>(delay, (pending) => {
          // Remove the settled entry before committing so a reentrant edit retains its new
          // controller. Undefined is a valid custom clear value and must commit too.
          if (this.debounceControllers.get(id) === created) {
            this.debounceControllers.delete(id);
          }
          commit(pending);
        }, () => this.ownerDocument?.defaultView);
      controller = created;
      this.debounceControllers.set(id, created);
    }
    // Read the current debounce on every edit so delay changes reach surviving controllers.
    controller.delayMs = delay;
    controller.push(value);
  }

  /** Whether that field currently holds an uncommitted edit -- i.e. the user is mid-edit and owns
   *  the control (and its caret) until they pause, blur, or commit. */
  private hasPendingDebounce(id: string): boolean {
    return this.debounceControllers.get(id)?.pending ?? false;
  }

  /** The value a field renders: its pending debounced edit while one is armed (including a pending
   *  `undefined`), else the committed value. */
  private renderedValue(id: string, committed: LyraFilterBarFieldValue): LyraFilterBarFieldValue {
    const controller = this.debounceControllers.get(id);
    return controller?.pending ? controller.pendingValue : committed;
  }

  private onControlChange = (def: LyraFilterBarFilterDefinition, e: Event): void => {
    if (this.disabled) return;
    // Only a quick-range commit from date-input supplies appliedPreset.
    const control = e.target as HTMLElement & {
      value: LyraFilterBarFieldValue;
      appliedPreset?: LyraDateRangePreset;
    };
    if (def.type === 'combobox' && this.isDebounced(def.debounce)) {
      this.scheduleDebounce(def.filterId, control.value, def.debounce);
      return;
    }
    this.setFilterValue(def.filterId, control.value, control.appliedPreset);
  };

  private onCustomControlChange = (
    def: LyraFilterBarCustomDefinition,
    generation: number,
    e: Event,
  ): void => {
    e.stopPropagation();
    if (this.disabled || !this.isCurrentCustomContext(def, generation)) return;
    const next = def.custom.adapter.valueFromEvent(e);
    // The adapter is application code and may have replaced the schema.
    if (!this.isCurrentCustomContext(def, generation)) return;
    if (this.isDebounced(def.debounce)) {
      this.scheduleDebounce(def.filterId, next, def.debounce, (pending) =>
        this.setCustomContextValue(def, generation, pending)
      );
      return;
    }
    this.setCustomContextValue(def, generation, next);
  };

  /** A `'text'` filter's keystroke: commits immediately, or (with a positive `debounce`) parks the
   *  value until the user pauses. */
  private onTextInput(def: LyraFilterBarTextDefinition, e: Event): void {
    if (this.disabled) return;
    const next = (e.target as HTMLElement & { value: string }).value ?? '';
    if (!this.isDebounced(def.debounce)) {
      this.cancelDebounce(def.filterId);
      this.setFilterValue(def.filterId, next);
      return;
    }
    this.scheduleDebounce(def.filterId, next, def.debounce);
  }

  /** Commits an in-flight keystroke/selection right now, ahead of its own delay -- the field's own
   *  `change`, or its blur. A no-op when nothing is pending, so it is safe to call on every blur.
   *  The settle callback drops the map entry, so a flushed field is left in the same state a
   *  naturally-settled one is: no controller, nothing pending. */
  private flushDebounce(id: string): void {
    this.debounceControllers.get(id)?.flush();
  }

  /** Discards an in-flight keystroke/selection without committing it -- one filter's, or (with no
   *  argument) every filter's. `syncTextControls()` then pushes the authoritative value back into
   *  an uncontrolled `'text'` field on the next render (a `'combobox'` field's own `.value=`
   *  binding reverts on its own, being fully controlled), so the discarded draft does not linger
   *  on screen either. */
  private cancelDebounce(id?: string): void {
    for (const [key, controller] of this.debounceControllers) {
      if (id !== undefined && key !== id) continue;
      // Dispose dropped controllers to block queued callbacks. The
      // next edit creates a fresh controller with the current delay.
      controller.dispose();
      this.debounceControllers.delete(key);
    }
  }

  private onFieldFocusout(id: string, event?: Event): void {
    if (event && focusStaysInside(event)) return;
    // Flush before marking touched to avoid flashing required errors against the stale value.
    this.flushDebounce(id);
    this.markTouched(id);
  }

  private repairFocusAfterChipRemoval(
    index: number,
    filterId: string,
    shouldRepairFocus: boolean
  ): void {
    const generation = ++this.chipFocusGeneration;
    if (!shouldRepairFocus) return;
    // This removal owns its own, more specific landing (the cleared filter's control).
    this.updateFocusGeneration += 1;
    this.unsettledFocusRepair = undefined;
    this.chipRemovalRepairPending = true;
    void this.updateComplete.then(() => {
      this.chipRemovalRepairPending = false;
      if (!this.isConnected || this.disabled || generation !== this.chipFocusGeneration) return;
      const chips = this.renderRoot.querySelectorAll<HTMLElement>('[part="chip"]');
      const chip = chips[Math.min(index, chips.length - 1)];
      const control = Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[data-filter-id]'))
        .find((candidate) => candidate.dataset['filterId'] === filterId);
      // Focus fallback goes from neighboring chip to own control,
      // first control, then group. Preserve deliberate focus moves.
      const target =
        (chip ? collectFocusableElements(chip)[0] : undefined) ??
        (control ? collectFocusableElements(control)[0] : undefined) ??
        collectFocusableElements(this)[0] ??
        this.renderRoot.querySelector<HTMLElement>('[part="base"]');
      restoreComposedFocus(this, true, target);
    });
  }

  private clearFilter(id: string, shouldRepairFocus = false): void {
    if (this.disabled) return;
    // Cancel pending edits to prevent undoing the chip removal.
    this.cancelDebounce(id);
    const index = this.activeEntries.findIndex((entry) => entry.def.filterId === id);
    const def = this._filters.find((f) => f.filterId === id);
    if (!def) return;
    const clearValue: LyraFilterBarFieldValue =
      def.type === 'custom'
        ? def.custom.adapter.clearValue
        : def.type === 'chip'
          // Chip filters may declare a clear value. A domain
          // sentinel also needs isEmpty to count as cleared.
          ? def.clearValue ?? ''
          : def.type === 'checkbox-menu' || (def.type === 'combobox' && def.multiple)
            ? []
            : '';
    this.setFilterValue(id, clearValue);
    this.repairFocusAfterChipRemoval(
      Math.max(0, index),
      id,
      shouldRepairFocus
    );
  }

  private displayValueFor(
    def: LyraFilterBarFilterDefinition,
    value: LyraFilterBarFieldValue
  ): string {
    return formatFilterDisplayValue(def, value, this.effectiveLocale);
  }

  /** The filters `render()`'s chip row shows -- every non-empty filter under `'all'` (the
   *  default), only those whose value differs from their own `defaultValue` under `'changed'`, or
   *  none at all under `'hidden'` -- see `activeFiltersDisplay`. `clearFilter()`'s own focus-repair
   *  index is computed against this same list, so it always matches the chips actually rendered
   *  regardless of display mode. */
  private get activeEntries(): {
    def: LyraFilterBarFilterDefinition;
    display: string;
  }[] {
    if (this.activeFiltersDisplay === 'hidden') return [];
    return this._filters
      .filter((def) => !this.isEmpty(def, this.valueFor(def)))
      .filter(
        (def) =>
          this.activeFiltersDisplay !== 'changed' ||
          !filterValueEqualsDefault(this.valueFor(def), def.defaultValue)
      )
      .map((def) => ({
        def,
        display: this.displayValueFor(def, this.valueFor(def)),
      }));
  }

  /** Every pending filter debounce dies with the element. Without this a detached filter bar
   *  would still fire its timer and emit `lr-input` after teardown; a re-parent (which also runs
   *  this) simply drops the uncommitted keystroke, which the next keystroke or blur re-commits. */
  override disconnectedCallback(): void {
    for (const name of CONTAINED_CONTROL_EVENTS)
      this.renderRoot?.removeEventListener(name, containShadowChildEvent);
    super.disconnectedCallback();
    this.cancelDebounce();
    this.resetLostFocus = false;
    this.chipFocusGeneration += 1;
    this.updateFocusGeneration += 1;
    this.unsettledFocusRepair = undefined;
    this.chipRemovalRepairPending = false;
    this.closeCheckboxMenus();
    this.schemaAbortController?.abort();
    this.schemaAbortController = undefined;
    this.schemaGeneration += 1;
  }

  /** Closes every composed `'checkbox-menu'` dropdown outright. `<lr-popover>` deliberately
   *  *suspends* rather than closes on disconnect, so a filter bar moved between containers would
   *  otherwise come back with a menu the user never reopened -- the same transient-state reset
   *  this component already does for an in-flight debounce and the custom-renderer schema. Closing
   *  on both edges covers the case where the detached update lands too late to take effect. */
  private closeCheckboxMenus(): void {
    for (const menu of this.renderRoot?.querySelectorAll<HTMLElement & { open: boolean }>(
      `${tag('dropdown')}[data-filter-id]`
    ) ?? []) {
      if (menu.open) menu.open = false;
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    for (const name of CONTAINED_CONTROL_EVENTS)
      this.renderRoot.addEventListener(name, containShadowChildEvent);
    if (this.hasUpdated) this.closeCheckboxMenus();
    if (!this.schemaAbortController || this.schemaAbortController.signal.aborted) {
      this.renewSchemaContext();
      if (this.hasUpdated) this.requestUpdate();
    }
    if (this.hasUpdated) {
      queueMicrotask(() => {
        if (!this.isConnected) return;
        this.syncTextControls();
        this.syncControlledPickers();
      });
    }
  }

  /** Pushes an *external* `value` change back into each uncontrolled `'text'` field -- a host
   *  write, a chip removal, a `reset()`. Skipped entirely while that field has a debounce in
   *  flight: the user is mid-edit and owns the field (and its caret) until they pause. */
  private syncTextControls(): void {
    if (!this._filters.some((def) => def.type === 'text')) return;
    const fields = new Map<string, HTMLElement & { value: string }>();
    for (const node of this.renderRoot.querySelectorAll(
      `${tag('input')}[data-filter-id]`
    )) {
      const element = node as HTMLElement & { value: string };
      const id = element.dataset['filterId'];
      if (id !== undefined) fields.set(id, element);
    }
    for (const def of this._filters) {
      if (def.type !== 'text' || this.hasPendingDebounce(def.filterId)) continue;
      const field = fields.get(def.filterId);
      if (!field) continue;
      const raw = ownFieldValue(this._value, def.filterId);
      const next = typeof raw === 'string' ? raw : '';
      if (field.value !== next) field.value = next;
    }
  }

  /** The `.value=` a composed select, combobox or date input is bound to for one filter. */
  private pickerBindingValue(def: LyraFilterBarControlDefinition): unknown {
    if (def.type === 'combobox') {
      const effective = this.renderedValue(def.filterId, this.valueFor(def));
      if (def.multiple) return Array.isArray(effective) ? effective : [];
      return typeof effective === 'string' ? effective : undefined;
    }
    const value = this.valueFor(def);
    if (def.type === 'date' || def.type === 'date-range') return typeof value === 'string' ? value : '';
    return typeof value === 'string' ? value : undefined;
  }

  /** Re-asserts each composed select, combobox and date input's bound value. Those bindings are
   *  controlled, but Lit's dirty check compares against the last value it wrote, not the control's
   *  live value: a host that rejects an edit by writing the previous `value` back, or a discarded
   *  debounced pick, leaves the binding unchanged while the control still shows the rejected
   *  selection. Only a control whose live value differs is written. */
  private syncControlledPickers(): void {
    const selector = [tag('select'), tag('combobox'), tag('date-input')]
      .map((name) => `${name}[data-filter-id]`)
      .join(', ');
    const controls = this.renderRoot.querySelectorAll<HTMLElement & { value: unknown }>(selector);
    if (controls.length === 0) return;
    const definitions = new Map(this._filters.map((def) => [def.filterId, def]));
    for (const control of controls) {
      const def = definitions.get(control.dataset['filterId'] ?? '');
      if (!def || def.type === 'chip' || def.type === 'custom' || def.type === 'text' ||
        def.type === 'checkbox-menu') continue;
      const intended = this.pickerBindingValue(def);
      const live = control.value;
      const same = Array.isArray(intended)
        ? Array.isArray(live) && sameFieldValue(intended as readonly string[], live as readonly string[])
        : (intended ?? '') === (live ?? '');
      if (!same) control.value = intended;
    }
  }

  private get resetDisabled(): boolean {
    return this.disabled || this.loading ||
      !(this.hasChangedFilters || (this.activeFiltersDisplay !== 'changed' && this.hasActiveFilters));
  }

  private resetLostFocus = false;
  /** Set in `willUpdate()` while focus is inside this shadow root: the index of the focused chip
   *  (`-1` for any other focused part). `updated()` consumes it. */
  private focusBeforeUpdate: number | undefined;
  private updateFocusGeneration = 0;
  /** A repair `repairFocusAfterUpdate()` started but has not settled. An update queued before the
   *  composed children resolve finds focus already dropped, so it inherits this instead. */
  private unsettledFocusRepair: number | undefined;
  private chipRemovalRepairPending = false;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('disabled') && this.disabled) this.cancelDebounce();
    const focused = shadowFocusTarget(this);
    this.resetLostFocus = focused?.matches('[part="reset-button"]') === true &&
      this.resetDisabled;
    this.focusBeforeUpdate = focused
      ? Array.from(this.renderRoot.querySelectorAll('[part="chip"]')).indexOf(focused)
      : this.unsettledFocusRepair;
    this.unsettledFocusRepair = undefined;
  }

  /** An update can unmount or disable the focused part -- a chip hidden by `activeFiltersDisplay`
   *  or cleared by a `value` write, a control whose filter left the schema, every control under
   *  `disabled`. Once the composed children have applied it, focus that was stranded moves to the
   *  chip now at the same position, else the first focus target, else the group surface. Focus
   *  that survived, or that the user moved elsewhere, is left alone. */
  private repairFocusAfterUpdate(chipIndex: number): void {
    const generation = ++this.updateFocusGeneration;
    this.unsettledFocusRepair = chipIndex;
    const children = Array.from(
      this.renderRoot.querySelectorAll('[data-filter-id], [part="chip"], [part="reset-button"]'),
    ).map((child) => (child as Partial<{ updateComplete: Promise<unknown> }>).updateComplete ?? Promise.resolve());
    void Promise.all(children).then(() => {
      // A newer update owns the focus repair, inheriting it if focus is already lost.
      if (generation !== this.updateFocusGeneration || !this.isConnected || this.isUpdatePending) return;
      this.unsettledFocusRepair = undefined;
      const chips = this.renderRoot.querySelectorAll<HTMLElement>('[part="chip"]');
      const chip = chipIndex >= 0 && chips.length > 0
        ? chips[Math.min(chipIndex, chips.length - 1)]
        : undefined;
      const target =
        (chip ? collectFocusableElements(chip)[0] : undefined) ??
        collectFocusableElements(this)[0] ??
        this.renderRoot.querySelector<HTMLElement>('[part="base"]');
      restoreComposedFocus(this, true, target);
    }, () => undefined);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    ensureLazyChildren(this, 'filter-bar', true);
    // Only value/schema changes or disabling a field with
    // a pending draft can leave text out of sync.
    if (changed.has('value') || changed.has('filters') || changed.has('disabled')) {
      this.syncTextControls();
      this.syncControlledPickers();
    }
    const focusBeforeUpdate = this.focusBeforeUpdate;
    this.focusBeforeUpdate = undefined;
    if (focusBeforeUpdate !== undefined && !this.resetLostFocus && !this.chipRemovalRepairPending) {
      this.repairFocusAfterUpdate(focusBeforeUpdate);
    }
    if (this.resetLostFocus) {
      this.resetLostFocus = false;
      const gen = ++this.chipFocusGeneration;
      const reset = this.renderRoot.querySelector<HTMLElementTagNameMap['lr-button']>('[part="reset-button"]');
      void reset?.updateComplete.then(() => {
        if (gen !== this.chipFocusGeneration || !this.isConnected) return;
        const target = collectFocusableElements(this)[0] ?? this.renderRoot.querySelector<HTMLElement>('[part="base"]');
        restoreComposedFocus(this, true, target);
      });
    }
    if (changed.has('value') || changed.has('filters')) {
      const invalidFilterIds = this.invalidFilterIds;
      const valid = invalidFilterIds.length === 0;
      const key = JSON.stringify({ valid, invalidFilterIds });
      if (key !== this.lastValidityKey) {
        this.lastValidityKey = key;
        this.emit('lr-validity-change', Object.freeze({
          valid,
          invalidFilterIds: Object.freeze([...invalidFilterIds]),
        }));
      }
    }
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  private onCheckboxMenuToggle(
    def: LyraFilterBarCheckboxMenuDefinition,
    event: Event
  ): void {
    event.stopPropagation();
    event.preventDefault();
    if (this.disabled) return;
    const detail = (event as CustomEvent<{ value: string; checked: boolean }>).detail;
    const current = this.valueFor(def);
    const selected = Array.isArray(current)
      ? current.filter((entry): entry is string => typeof entry === 'string')
      : [];
    const next = detail.checked
      ? selected.includes(detail.value)
        ? selected
        : [...selected, detail.value]
      : selected.filter((entry) => entry !== detail.value);
    this.setFilterValue(def.filterId, Object.freeze(next));
  }

  /** @internal */
  protected renderCheckboxMenu(
    definition: LyraFilterBarCheckboxMenuDefinition,
    value: LyraFilterBarFieldValue,
    error: string,
  ): TemplateResult {
    return renderCheckboxMenuControl(this.createControlHost(), definition, value, error);
  }

  private createControlHost(): FilterBarControlHost {
    const bar = this;
    return {
      get strings() { return bar.strings; },
      get disabled() { return bar.disabled; },
      get effectiveLocale() { return bar.effectiveLocale; },
      get touchedFilters() { return bar.touchedFilters; },
      get schemaGeneration() { return bar.schemaGeneration; },
      get schemaSignal() { return bar.schemaSignal; },
      hasFilterDefinition: (def) => bar._filters.includes(def),
      valueFor: (def) => bar.valueFor(def),
      renderedValue: (id, committed) => bar.renderedValue(id, committed),
      localizeFieldRequired: () => bar.localize('fieldRequired'),
      markTouched: (id) => bar.markTouched(id),
      onFieldFocusout: (id, event) => bar.onFieldFocusout(id, event),
      onControlChange: (def, e) => bar.onControlChange(def, e),
      onCustomControlChange: (def, generation, e) => bar.onCustomControlChange(def, generation, e),
      setCustomContextValue: (def, generation, value, supersedePending) =>
        bar.setCustomContextValue(def, generation, value, supersedePending),
      onTextInput: (def, e) => bar.onTextInput(def, e),
      flushDebounce: (id) => bar.flushDebounce(id),
      onCheckboxMenuToggle: (def, event) => bar.onCheckboxMenuToggle(def, event),
    };
  }

  private get reservesValidationSpacer(): boolean {
    return this._filters.some((def) => {
      if (def.type === 'chip') return false;
      if (def.required) return true;
      return (def.type === 'date' || def.type === 'date-range') && (Boolean(def.min) || Boolean(def.max));
    });
  }

  private rendersValidationError(def: LyraFilterBarFilterDefinition): boolean {
    return Boolean(def.required) &&
      this.touchedFilters.has(def.filterId) &&
      this.isEmpty(def, this.valueFor(def));
  }

  override render(): TemplateResult {
    const hostLabel = this.getAttribute('aria-label');
    const accessibleLabel = hostLabel === ''
      ? ''
      : resolveAccessibleName(this, this.label) ?? nothing;
    const active = this.activeEntries;
    const activeDisplay = new Map(active.map((entry) => [entry.def.filterId, entry.display]));
    const controlHost = this.createControlHost();
    const reserveSpacer = this.reservesValidationSpacer;
    const localizeChipLabel = (values: { key: string; value: string }): string =>
      this.localize('retrievalFilterChipLabel', undefined, values);
    // Bind flush to avoid blank lines under inherited preserving white-space.
    return html`<div part="base" role="group" tabindex="-1" aria-label=${accessibleLabel}
      >${renderMissingNotice(this)}<div part="controls"
        >${repeat(this._filters
            // Exclude chip filters before rendering wrappers to avoid empty validation-spacer
            // columns. Unknown types must still fall back to select.
            .filter((def): def is LyraFilterBarControlDefinition => def.type !== 'chip'),
            (def) => def.filterId,
            (def) => html`<div part=${SAFE_FILTER_ID_PART.test(def.filterId) ? `field field-${def.filterId}` : 'field'}
              >${renderFilterControl(controlHost, def, activeDisplay.get(def.filterId))}${reserveSpacer
                ? html`<span
                    class="validation-spacer"
                    aria-hidden="true"
                    ?hidden=${this.rendersValidationError(def)}
                  ></span>`
                : nothing}</div
            >`)}<div class="actions"
          ><div class="reset-field"
            ><lr-button
                part="reset-button"
                .strings=${this.strings}
                appearance="quiet"
                ?disabled=${this.resetDisabled}
                @click=${() => this.reset()}
              >${this.localize('filterBarReset')}</lr-button
              >${reserveSpacer
                ? html`<span class="validation-spacer" aria-hidden="true"></span>`
                : nothing}</div
            ><span part="end" ?hidden=${!this.slotPresence.has('end')}
              ><span class="end-actions"><slot name="end"></slot></span
              >${reserveSpacer
                ? html`<span class="validation-spacer" aria-hidden="true"></span>`
                : nothing}</span
            ></div
          >${this.loading
            ? html`<div class="reset-field"
                ><lr-spinner part="status" .strings=${this.strings}></lr-spinner
                >${reserveSpacer
                  ? html`<span class="validation-spacer" aria-hidden="true"></span>`
                  : nothing}</div>`
            : nothing}</div
        >${active.length > 0
          ? html`<div
              part="active-filters"
              role="group"
              aria-label=${this.localize('filterBarActiveFilters')}
            ><lr-chip-group part="chips" .strings=${this.strings}
                >${repeat(
                  active,
                  ({ def }) => def.filterId,
                  ({ def, display }) => html`<lr-chip
                    part="chip"
                    .strings=${this.strings}
                    ?removable=${!this.disabled}
                    value=${def.filterId}
                    @lr-remove=${(e: Event) => {
                      e.stopPropagation();
                      const chip = e.currentTarget as HTMLElement;
                      this.clearFilter(
                        def.filterId,
                        (() => {
                          const active = shadowFocusTarget(chip);
                          return (active as Partial<Node> | null)?.nodeType === 1;
                        })()
                      );
                    }}
                    >${renderActiveFilterChipContent(localizeChipLabel, def.label, display)}</lr-chip
                  >`
                )}</lr-chip-group
              ></div>`
          : nothing}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-filter-bar': LyraFilterBar;
  }
}
