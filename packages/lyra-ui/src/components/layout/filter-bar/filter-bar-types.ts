import type { LyraDateRangePreset } from '../../forms/date-picker/date-picker.class.js';
import type { LyraInputType } from '../../forms/input/input.class.js';
import type { LyraSize } from '../../../internal/variants.js';
import type { TemplateResult } from 'lit';

// Public filter definition, value and event types of `lr-filter-bar`.

// GENERATED DEFAULT-STRING SLICE IMPORT: END

// Deliberately NOT a bare side-effect import of the composed controls' own `.class.js` modules
// (select/combobox/dropdown/dropdown-item/option/date-input/input/chip/chip-group/button/
// spinner): every composed element below is rendered by tag name in `html` templates with zero
// compile-time coupling. This file is therefore a genuinely side-effect-free
// class module (see coding-conventions.md's "Granular, tree-shakeable exports"), which is what makes
// `filter-bar-register.ts` (the lean registration entry -- see its own header comment) actually
// lean.

/** Which existing Lyra input family renders a given filter -- this component composes these,
 *  it never invents a new filter-input type of its own. `'date'` and `'date-range'` both map
 *  to `<lr-date-input>` (single vs. `mode="range"`); `'select'`/`'combobox'` map to their
 *  same-named counterparts, with `combobox`'s own `multiple` opting into a multi-value filter;
 *  `'text'` -- an open-ended free-text query rather than a closed choice set -- maps to
 *  `<lr-input>`, composed exactly like the rest (its own label/hint/error chrome, its own
 *  `required`), with this component adding only the optional `debounce` every free-text filter
 *  otherwise hand-rolls at the call site. `'checkbox-menu'` maps to `<lr-dropdown>` plus one
 *  `<lr-dropdown-item type="checkbox">` per option -- the library's own checkbox menu, a
 *  toolbar-button shape for a small fixed set of independently togglable categories, with the
 *  same `string[]` value a `'combobox'` with `multiple` carries. `'custom'` delegates rendering
 *  and event-to-value conversion to the definition's `custom` adapter, so an existing Lyra
 *  control can participate without this component growing a branch for every control family.
 *  `'chip'` is the one type that maps to no control at all: its value is owned by a widget
 *  elsewhere on the page, and this component renders only its active-filter chip. */
export type LyraFilterBarControlType =
  | 'select'
  | 'combobox'
  | 'checkbox-menu'
  | 'date'
  | 'date-range'
  | 'text'
  | 'chip'
  | 'custom';

/** One closed-set choice for a `'select'`/`'combobox'` filter. */
export interface LyraFilterBarOption {
  readonly value: string;
  readonly label: string;
  /** Optional decorative leading visual rendered into the `<lr-option>`'s `start` slot — a status
   *  dot, a type glyph, a flag. Deliberately general Lit content rather than an icon-name string,
   *  matching `LyraSegmentedItem`/`LyraPaletteItem`'s own `icon` fields. It is rendered inert and
   *  `aria-hidden`, so it never contributes to the option's accessible name. */
  readonly icon?: unknown;
  /** Extra text this option also matches on, forwarded verbatim to `<lr-option>`'s own
   *  `search-text`, so a `'combobox'` filter can match a long canonical key ("SEV-1 production
   *  outage") while the row keeps displaying the short `label` ("Urgent"). **`'combobox'` only.**
   *  The attribute is written on every choice type's `<lr-option>`, but only `<lr-combobox>`
   *  consults it: `<lr-select>`'s listbox type-ahead matches the option's `label` alone, so
   *  declaring `searchText` on a `'select'` filter's options changes nothing there, and a
   *  `'checkbox-menu'` has no text entry to match against at all. Omitted leaves the control's
   *  default (match on the label alone). */
  readonly searchText?: string;
  /**
   * Marks this option non-actionable: forwarded to `<lr-option>`'s own `disabled` for a `'select'`
   * or `'combobox'` filter, and to the composed `<lr-dropdown-item>`'s own `disabled` for a
   * `'checkbox-menu'` filter. The composed control already renders it as a genuinely disabled row
   * (no tab stop / roving stop, no hover or press affordance, `aria-disabled`) and already steps
   * roving/arrow-key navigation past it -- this field only forwards a value that control already
   * knows how to honour. Omitted or `false` renders the option enabled.
   */
  readonly disabled?: boolean;
}

/** One filter's current value. Built-in controls use strings/string arrays; an untyped boolean
 * `false` at that boundary is canonical empty while `true` remains set. Custom controls may use
 * either boolean meaning through their adapter (for example, an `lr-checkbox` filter). */
export type LyraFilterBarFieldValue = string | readonly string[] | boolean | undefined;

/** Value/label bridge for a custom filter control. The renderer wires one of the context's event
 * handlers to the control's committed-change event; the adapter turns that event into the plain
 * value stored by `lr-filter-bar`. */
export interface LyraFilterBarCustomControlAdapter {
  /** Reads the new filter value from the custom control's event. `event.currentTarget` is the
   * rendered control when the handler is attached directly to it. */
  readonly valueFromEvent: (event: Event) => LyraFilterBarFieldValue;
  /** Canonical value that means this custom filter is cleared. Cleared values are omitted from
   * the sparse bar value. */
  readonly clearValue: LyraFilterBarFieldValue;
  /** Optional domain-specific empty predicate. When omitted, `Object.is(value, clearValue)` is
   * used (with shallow string-array equality for array clear values). */
  readonly isEmpty?: (value: LyraFilterBarFieldValue) => boolean;
  /** Formats the stored value for the active-filter chip. When omitted, strings and arrays use
   * the same list formatting as built-in choice filters and booleans render as `true`/`false`.
   * `locale` is `effectiveLocale`, the same value every built-in filter type's own chip formatting
   * (`getListFormat`/`getDateTimeFormat`) already receives. */
  readonly formatValue?: (value: LyraFilterBarFieldValue, locale: string) => string;
}

/** Context supplied to a custom filter renderer. The renderer owns the custom control's markup
 * and should bind `value`, `disabled`, `required`, and `errorText` as appropriate for that
 * control, then attach `onValueChange` (or the more specific `onInput`/`onChange`) to its
 * committed-value event and `onFocusout` to its blur/focusout event. */
export interface LyraFilterBarCustomControlContext {
  /** The custom definition's stable business identity. */
  readonly filterId: string;
  readonly label: string;
  readonly definition: LyraFilterBarCustomDefinition;
  /** While `definition.debounce` has a commit pending, this is that pending value rather than the
   *  last-committed one -- exactly like `'combobox'`'s own debounce -- so a renderer that binds
   *  this as a fully controlled `.value=` never reverts mid-delay. Otherwise the last-committed
   *  value, same as always. */
  readonly value: LyraFilterBarFieldValue;
  readonly disabled: boolean;
  readonly required: boolean;
  readonly errorText: string;
  /** Aborted when this exact schema is replaced, removed, disconnected, or superseded after
   * reconnect, so async custom renderers can release their work. */
  readonly signal: AbortSignal;
  /** Monotonic schema identity for diagnostics and cache keys. */
  readonly generation: number;
  /** Directly commits a value, useful for a custom control whose event has no DOM event payload.
   *  It supersedes a pending `definition.debounce` commit, which is discarded. */
  readonly setValue: (value: LyraFilterBarFieldValue) => void;
  /** Reads the adapter value and commits it -- immediately, or (with `definition.debounce` set) via
   *  that same delayed-commit path; stopPropagation is handled by the filter bar. */
  readonly onValueChange: (event: Event) => void;
  /** Aliases for consumers whose custom control uses native-style input/change naming. */
  readonly onInput: (event: Event) => void;
  readonly onChange: (event: Event) => void;
  /** Marks the custom filter touched so required validation becomes visible, flushing a pending
   *  `definition.debounce` commit first so an unflushed edit never flashes a stale required error. */
  readonly onFocusout: () => void;
}

/** Renderer and adapter for a `type: "custom"` filter definition. The returned control is placed
 * inside the filter bar's `filter-control` part and is re-rendered with the current value. */
export interface LyraFilterBarCustomControl {
  readonly render: (context: LyraFilterBarCustomControlContext) => TemplateResult;
  readonly adapter: LyraFilterBarCustomControlAdapter;
}

/** Whether a filter's `label` renders as the composed control's own visible label -- `'visible'`, the default -- is routed to
 *  that control's accessible name instead (`'hidden'`), for a compact toolbar row, or is
 *  `'auto'`: rendered as the visible label while the bar's own allocation is wide enough for it,
 *  and visually clipped (never removed, so the name is unchanged) once it is not. */
export type LyraFilterBarLabelVisibility = 'visible' | 'hidden' | 'auto';

/** Which currently-active filters `render()`'s chip row shows -- see `LyraFilterBar.activeFiltersDisplay`. */
export type LyraFilterBarActiveFiltersDisplay = 'all' | 'changed' | 'hidden';

export interface LyraFilterBarDefinitionBase {
  /** Stable, unique business identity and the key used in `LyraFilterBarValue`. */
  readonly filterId: string;
  /** Visible label, forwarded to the composed control's own `label` prop (so it renders through
   *  that control's own label/hint/error chrome) -- caller-supplied content, not routed through
   *  `this.localize()` by this component (the same "data, not UI copy" carve-out a table's own
   *  column headers get). */
  readonly label: string;
  readonly placeholder?: string;
  readonly required?: boolean;
  readonly defaultValue?: string | readonly string[] | boolean;
}

/** The fields every built-in (non-`'custom'`) filter type forwards to whichever Lyra control it
 *  composes. They live here rather than on each type so one filter row can be declared compact,
 *  adorned and labelled the same way regardless of which control renders it. A `'custom'`
 *  definition deliberately does NOT extend this: its renderer owns the control's markup outright,
 *  so a field this component could not forward anywhere would be inert public API. */
export interface LyraFilterBarComposedDefinitionBase extends LyraFilterBarDefinitionBase {
  /** Forwarded to the composed control's own `size`, the library's one shared control ladder.
   *  Defaults to `'m'`, matching every one of those controls' own default. */
  readonly size?: LyraSize;
  /** Optional decorative leading visual rendered into the composed control's own `start` slot,
   *  exactly like `LyraFilterBarOption.icon`: inert and `aria-hidden`, so it never contributes to
   *  the field's accessible name. */
  readonly icon?: unknown;
  /** Whether `label` renders as the composed control's own visible label (`'visible'`, the
   *  default) or is routed to its accessible name instead (`'hidden'`) -- which also supplies the
   *  label as the control's `placeholder` when the definition declares none, so the field still
   *  reads as itself with no stacked label above it. The label never simply disappears: routing it
   *  is the point, and a filter whose label were dropped would leave the control unnamed.
   *
   *  `'auto'` is the width-dependent middle: the label renders exactly as `'visible'` does --
   *  same stacked label element, same accessible name computed from it, no `aria-label` and no
   *  placeholder fallback -- and is *visually clipped* by this component's own stylesheet once the
   *  bar's own allocation drops below `30rem` (a container query on the host, so it reads the bar's
   *  allocated width and not the viewport's). Clipped, never removed: the name comes from the same
   *  node at every width, which is exactly what visually hiding `::part(filter-control-label)` from
   *  a consumer stylesheet could not achieve. The threshold is fixed rather than themeable -- a
   *  container query's prelude cannot read a custom property, so a `--lr-*` hook for it would parse
   *  and silently never apply. */
  readonly labelVisibility?: LyraFilterBarLabelVisibility;
}

/** The composed fields whose control also ships a built-in clear action. `'checkbox-menu'` is
 *  deliberately absent: its composed `<lr-dropdown>` has no clear affordance of its own, and the
 *  active-filter chip's own remove action already clears it. */
interface LyraFilterBarClearableDefinitionBase extends LyraFilterBarComposedDefinitionBase {
  /** Forwarded to the composed control's own clear action (`clearable` on `<lr-input>`/
   *  `<lr-combobox>`/`<lr-select>`, the same option under its `with-clear` spelling on
   *  `<lr-date-input>`). Defaults to `false`, matching those controls' own default. */
  readonly clearable?: boolean;
}

export interface LyraFilterBarSelectDefinition extends LyraFilterBarClearableDefinitionBase {
  readonly type: 'select';
  readonly options: readonly LyraFilterBarOption[];
}

/** A `'checkbox-menu'` filter: `<lr-dropdown>` plus one `<lr-dropdown-item type="checkbox">`
 *  (`role="menuitemcheckbox"`) per option, behind a single toolbar trigger button. Its value is a
 *  `string[]` exactly like a `'combobox'` with `multiple`, so the two are interchangeable in the
 *  bar's value record, chips, reset path and events -- the choice between them is an interaction
 *  one: a searchable list of many values versus a small fixed set toggled in place. Unlike every
 *  other built-in type it renders no stacked label above its control; the trigger button carries
 *  the label as its own text, and `labelVisibility: 'hidden'` makes that text visually hidden
 *  (never removed) so the button keeps its accessible name. */
export interface LyraFilterBarCheckboxMenuDefinition extends LyraFilterBarComposedDefinitionBase {
  readonly type: 'checkbox-menu';
  readonly options: readonly LyraFilterBarOption[];
}

export interface LyraFilterBarComboboxDefinition extends LyraFilterBarClearableDefinitionBase {
  readonly type: 'combobox';
  readonly options: readonly LyraFilterBarOption[];
  /** A `multiple` combobox filter collapses past the composed `<lr-combobox>`'s own
   *  `max-options-visible` (default `3`, not forwarded by this component) into a localized "+N"
   *  overflow indicator -- the same substance as `<lr-select>`'s own `multiple`-mode overflow chip.
   *  Like that chip, it carries a second, distinguishing `tag-overflow` part alongside the plain
   *  `tag` part, forwarded here as `filter-control-tag-overflow` so a consumer can style just the
   *  overflow indicator without also restyling every ordinary selected tag. */
  readonly multiple?: boolean;
  /** `'combobox'` only -- how long (ms) to wait after the last selection change (a pick, a
   *  multi-select toggle, an `allowCustomValue`/`allowCreate` commit, or the clear action) before
   *  committing it to `value` and emitting a single `lr-input`, coalescing a burst of rapid picks
   *  into one commit the same way `'text'`'s own `debounce` coalesces keystrokes. Omitted, `0`, or
   *  a non-finite value means no debounce at all: every change commits immediately. Unlike
   *  `'text'`, the composed `<lr-combobox>`'s `.value=` binding stays fully controlled throughout:
   *  while a commit is pending, it renders that pending selection rather than the last-committed
   *  `value`, so the control's own display never reverts mid-delay. A pending debounce is flushed
   *  by the control's own blur/focusout and cancelled outright by `reset()`, a chip removal, and
   *  disconnection -- identical to `'text'`. */
  readonly debounce?: number;
  /** Forwarded to the composed `<lr-combobox>`'s own `empty-text`: what its listbox shows when a
   *  query matches none of the declared options ("No matching tags"). `'combobox'` only. Caller
   *  copy, so -- like `label` -- it is not routed through `this.localize()`; omitted leaves that
   *  control's own localized default in place. */
  readonly emptyText?: string;
}

export interface LyraFilterBarTextDefinition extends LyraFilterBarClearableDefinitionBase {
  readonly type: 'text';
  /** `'text'` only -- how long (ms) to wait after the last keystroke before committing the typed
   *  value to `value` and emitting a single `lr-input`, so a server-side query runs once per pause
   *  instead of once per character. Omitted, `0`, or a non-finite value means no debounce at all:
   *  every keystroke commits immediately. A pending debounce is always flushed by the field's own
   *  `change`/blur (so a blur never loses the last keystroke) and cancelled outright by
   *  `reset()`, a chip removal, and disconnection. Ignored for every other `type`, whose commits
   *  are discrete choices with nothing to debounce. */
  readonly debounce?: number;
  /** Forwarded verbatim to the composed `<lr-input>`'s own `type`, so a `'text'` filter can render
   *  as `search`/`email`/`tel`/`url`/etc. instead of the default `text`. `'text'` only. */
  readonly inputType?: LyraInputType;
}

interface LyraFilterBarDateDefinitionBase extends LyraFilterBarClearableDefinitionBase {
  /** ISO `YYYY-MM-DD` lower bound, forwarded to `<lr-date-input>`'s own `min`. `'date'`/`'date-range'` only. */
  readonly min?: string;
  /** ISO `YYYY-MM-DD` upper bound, forwarded to `<lr-date-input>`'s own `max`. `'date'`/`'date-range'` only. */
  readonly max?: string;
}

export interface LyraFilterBarDateDefinition extends LyraFilterBarDateDefinitionBase {
  readonly type: 'date';
}

export interface LyraFilterBarDateRangeDefinition extends LyraFilterBarDateDefinitionBase {
  readonly type: 'date-range';
  /** Quick-range options ("Last 7 days", "This month", "All time") forwarded verbatim to the
   *  composed `<lr-date-input>`'s own `presets`, exactly like `min`/`max` -- this is the dashboard
   *  filter shape that row was built for, and `type: 'custom'` would mean hand-rendering the same
   *  control plus a full adapter just to set one property, forfeiting the built-in date-range chip
   *  localization on the way.
   *
   *  `'date-range'` only, deliberately not on the shared date base: a preset names two dates, so
   *  `<lr-date-picker>` ignores the list outside range mode, and declaring it on `'date'` would
   *  type-check a field that is guaranteed inert. Which preset a commit came from arrives on that
   *  edit's own `lr-input` as `appliedPreset`. */
  readonly presets?: readonly LyraDateRangePreset[];
}

export interface LyraFilterBarCustomDefinition extends LyraFilterBarDefinitionBase {
  readonly type: 'custom';
  readonly custom: LyraFilterBarCustomControl;
  /** How long (ms) to wait after the custom control's own committed-value event (whatever the
   *  adapter's `valueFromEvent` reads via `context.onValueChange`/`onInput`/`onChange`) before
   *  committing it to `value` and emitting a single `lr-input` -- identical to `'text'`'s
   *  per-keystroke debounce and `'combobox'`'s per-selection-change debounce, and sharing the same
   *  per-`filterId` debounce-controller map, so it needs no separate wiring. Omitted, `0`, or a
   *  non-finite value means no debounce at all: every commit lands immediately. While a commit is pending, `context.value` renders that pending value
   *  rather than the last-committed `value` -- exactly like `'combobox'` -- so a custom control
   *  bound to it as a fully controlled `.value=` never reverts mid-delay. A pending debounce is
   *  flushed by `context.onFocusout` and cancelled outright by `reset()`, a chip removal, and
   *  disconnection, identical to `'text'`/`'combobox'`, so a custom free-text filter needs no hand-rolled timer or flush/cancel lifecycle of its own. */
  readonly debounce?: number;
}

/** A control-less filter whose value is owned by a widget elsewhere on the page -- a calendar
 *  heatmap cell, a map selection, a chart brush. `<lr-filter-bar>` renders NO control for it and it
 *  occupies NO toolbar cell, but it is a filter in every other sense this component knows: it lives
 *  in `value` under its own `filterId`, rides every `lr-input`/`lr-reset` detail, counts toward
 *  `hasActiveFilters` and `invalidFilterIds`, renders a removable
 *  active-filter chip subject to `activeFiltersDisplay`, and is cleared by a chip removal and by
 *  `reset()` alongside every other filter.
 *
 *  It extends the shared definition base rather than the composed one for the same reason
 *  `'custom'` does: `size`/`icon`/`labelVisibility`/`clearable` have no control to be forwarded to,
 *  so declaring them would be inert public API. The inherited `placeholder` is likewise inert here
 *  (there is no field to place it in), exactly as it already is for `'custom'`. The inherited
 *  `required` IS honoured, but only in bookkeeping: a required-but-empty chip filter appears in
 *  `invalidFilterIds` and fails `checkValidity()`, while rendering no inline error -- this component
 *  renders no element for that filter on which one could appear, so the widget that owns the value
 *  owns its error affordance too. The inherited `defaultValue` is
 *  restored by `reset()` and compared by `activeFiltersDisplay: 'changed'` like any other type's. */
export interface LyraFilterBarChipDefinition extends LyraFilterBarDefinitionBase {
  readonly type: 'chip';
  /** The chip's text for the current value. `locale` is `effectiveLocale` -- the same value every
   *  built-in type's own chip formatting (`getListFormat`/`getDateTimeFormat`) and a custom
   *  adapter's `formatValue` already receive -- because such a value is normally a formatted string
   *  (a localized date) rather than a label looked up in an options list. Caller-supplied copy, so
   *  (like `label`) this component does not route the result through `this.localize()`; passing the
   *  locale is what lets the caller do it. Omitted falls back to the same ladder a custom adapter's
   *  omitted `formatValue` uses: a string array formats as a localized conjunction list, any other
   *  value renders `String(value)`, and `undefined` renders `''`. */
  readonly formatValue?: (value: LyraFilterBarFieldValue, locale: string) => string;
  /** The value written when this filter's chip is removed. Defaults to
   *  `''`, matching what every non-multi built-in type writes. Declare `[]` for a `string[]`-valued
   *  chip filter. A domain sentinel (`'all'`) must be paired with `isEmpty`, or the bar will treat
   *  the "cleared" value as still set and keep rendering a chip for it -- the identical pairing
   *  `LyraFilterBarCustomControlAdapter.clearValue`/`isEmpty` documents. */
  readonly clearValue?: LyraFilterBarFieldValue;
  /** Optional domain-specific empty predicate. Omitted, this filter uses the same built-in rule
   *  every non-`'custom'` type uses: absent, `false`, `''` and `[]` are empty, everything else is
   *  set. */
  readonly isEmpty?: (value: LyraFilterBarFieldValue) => boolean;
}

/** A host-declared filter. The discriminant makes choice options and custom adapters mandatory
 * exactly where runtime needs them, while excluding irrelevant fields from every other mode. */
export type LyraFilterBarFilterDefinition =
  | LyraFilterBarSelectDefinition
  | LyraFilterBarComboboxDefinition
  | LyraFilterBarCheckboxMenuDefinition
  | LyraFilterBarTextDefinition
  | LyraFilterBarDateDefinition
  | LyraFilterBarDateRangeDefinition
  | LyraFilterBarChipDefinition
  | LyraFilterBarCustomDefinition;

/**
 * The whole filter bar's current state: a plain, JSON-serializable object keyed by
 * `LyraFilterBarFilterDefinition.filterId`. This is the entire URL-querystring/app-state serialization
 * contract -- this component only reads and writes plain data through `value`, and never touches
 * `location`/`history`/storage itself; the host owns turning this object into (and back out of)
 * a querystring, matching every other Lyra "controlled" component's convention.
 */
export type LyraFilterBarValue = Readonly<Record<string, LyraFilterBarFieldValue>>;

/**
 * The `value` field shape one filter definition implies, at the type level only -- the same
 * per-definition narrowing `LyraPickerValue<Multiple>` (`picker-value.ts`) does for
 * `<lr-select>`/`<lr-combobox>`, applied to `<lr-filter-bar>`'s per-`filterId` value record
 * instead of a single control's own `value`. A `'checkbox-menu'` (always `string[]`, exactly like
 * a `multiple` `'combobox'`) and a `'combobox'` with `multiple: true` narrow to `readonly
 * string[]`; every other `'combobox'` and every `'select'`/`'text'`/`'date'`/`'date-range'` narrow
 * to `string`; a `'custom'` definition keeps the full unconstrained `LyraFilterBarFieldValue`,
 * since its adapter is free to use either boolean meaning (see `LyraFilterBarCustomControlAdapter`),
 * and so does a `'chip'` definition, whose value is owned by a widget this component never renders.
 */
export type LyraFilterBarDefinitionValue<D extends LyraFilterBarFilterDefinition> =
  D extends LyraFilterBarCheckboxMenuDefinition
    ? readonly string[]
    : D extends LyraFilterBarComboboxDefinition
      ? D extends { multiple: true }
        ? readonly string[]
        : string
      : D extends LyraFilterBarCustomDefinition
        ? LyraFilterBarFieldValue
        : D extends LyraFilterBarChipDefinition
          ? LyraFilterBarFieldValue
          : string;

/**
 * `LyraFilterBarValue` narrowed to a keyed record whose per-`filterId` value type follows the
 * matching entry in `Defs` -- the filter-bar analogue of `LyraPickerValue<Multiple>`.
 *
 * `readonly LyraFilterBarFilterDefinition[] extends Defs` is true only for that unnarrowed
 * default (mirroring the `boolean extends Multiple` check `LyraPickerValue` uses), so an untyped
 * `<lr-filter-bar>` -- every shipped call site -- keeps the general `LyraFilterBarValue` and
 * compiles unchanged. A literal `Defs` (typically declared with `as const satisfies readonly
 * LyraFilterBarFilterDefinition[]`) instead narrows each key to its own definition's value type.
 * This is deliberately types-only: the runtime shape (`LyraFilterBarFieldValue` per key) is
 * unchanged either way.
 *
 * ```ts
 * const FILTERS = [
 *   { filterId: 'status', label: 'Status', type: 'select', options: [...] },
 *   { filterId: 'tags', label: 'Tags', type: 'combobox', multiple: true, options: [...] },
 * ] as const satisfies readonly LyraFilterBarFilterDefinition[];
 * declare const bar: LyraFilterBar<typeof FILTERS>;
 * bar.value.status;  // string | undefined
 * bar.value.tags;    // readonly string[] | undefined
 * ```
 */
export type LyraFilterBarValueFor<
  Defs extends readonly LyraFilterBarFilterDefinition[],
> = readonly LyraFilterBarFilterDefinition[] extends Defs
  ? LyraFilterBarValue
  : Readonly<{
      [D in Defs[number] as D['filterId']]?: LyraFilterBarDefinitionValue<D>;
    }>;

export interface LyraFilterBarInputDetail<
  Defs extends readonly LyraFilterBarFilterDefinition[] = readonly LyraFilterBarFilterDefinition[],
> {
  /** The full current value of every filter, not just the one that changed. */
  readonly value: LyraFilterBarValueFor<Defs>;
  /** The filter that changed, or `undefined` when every filter changed at once (a `reset()`). */
  readonly filterId?: string;
  /** For a `'date-range'` filter committed from its quick-range row: the `presets` entry that
   *  produced this value, resolved from the composed `<lr-date-input>`'s own `appliedPreset`.
   *  `undefined` for every other filter type, and for a range picked or typed by hand.
   *
   *  A filter bar whose values round-trip through a query string has to persist WHICH preset is
   *  active rather than the pair it froze to -- "Last 7 days" must still mean the last 7 days after
   *  tomorrow's reload -- and that fact is not recoverable from `value`, which holds only the frozen
   *  ISO range. It rides the event rather than `value` because it is metadata about one edit, not a
   *  filter value: `value` stays the plain, JSON-serializable record it has always been. The entry
   *  is the bar's own frozen snapshot of the definition, so it compares identical to
   *  `filters[i].presets[j]`. */
  readonly appliedPreset?: LyraDateRangePreset;
}

export interface LyraFilterBarValidityDetail {
  readonly valid: boolean;
  /** Filter ids currently failing their own `required` check. */
  readonly invalidFilterIds: readonly string[];
}

export interface LyraFilterBarResetDetail<
  Defs extends readonly LyraFilterBarFilterDefinition[] = readonly LyraFilterBarFilterDefinition[],
> {
  readonly value: LyraFilterBarValueFor<Defs>;
}
