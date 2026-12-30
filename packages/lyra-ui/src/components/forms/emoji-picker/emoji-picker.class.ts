import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { html, isServer, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { styleMap } from '../../../internal/style-map.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { FormAssociated, isBarredFromValidation, isLiveDisabled } from '../../../internal/form-associated.js';
import { caseFold } from '../../../internal/search-haystack.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { captureFocusContinuity, deepActiveElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import {
  dispatchNativeEvent,
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import {
  frameConverter,
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraFrame,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
  type LyraSize,
} from '../../../internal/variants.js';
import { closeIcon } from '../../../internal/icons.js';
import { revealRange, revealRow } from '../../../internal/reveal-row.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { styles } from './emoji-picker.styles.js';
import {
  emojiDataLoadError,
  groupSnapshotLimits,
  loadEmojiDataOutcomeCached,
  snapshotEmojiGroups,
  type EmojiDataLoadFailure,
} from './emoji-data-loader.js';
import type { OptionalPeerFailure } from '../../../internal/optional-peer-failure.js';
// Data types live in ./emoji-types.js (extracted to break a type-only import cycle with
// emoji-data-loader.ts); re-exported so `export *` from lr-emoji-picker.js keeps the public paths.
import type { EmojiPickerItem, EmojiPickerGroup } from './emoji-types.js';
import {
  buildVirtualRows,
  EmojiVirtualRowPool,
  findVirtualRowIndex,
  virtualRowIndices,
  scheduleEmojiVirtualBatch,
  sharedUnfilteredItems,
  sharedUnfilteredVirtualRows,
  type EmojiVirtualBatchEntry,
  type VirtualEmojiRow,
} from './emoji-virtual-pool.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_emojiPickerEmpty, LYRA_DEFAULT_emojiPickerGridLabel, LYRA_DEFAULT_emojiPickerGroupActivities, LYRA_DEFAULT_emojiPickerGroupAnimalsNature, LYRA_DEFAULT_emojiPickerGroupComponent, LYRA_DEFAULT_emojiPickerGroupFlags, LYRA_DEFAULT_emojiPickerGroupFoodDrink, LYRA_DEFAULT_emojiPickerGroupObjects, LYRA_DEFAULT_emojiPickerGroupPeopleBody, LYRA_DEFAULT_emojiPickerGroupSmileysEmotion, LYRA_DEFAULT_emojiPickerGroupSymbols, LYRA_DEFAULT_emojiPickerGroupTravelPlaces, LYRA_DEFAULT_emojiPickerGroupUnknown, LYRA_DEFAULT_emojiPickerInputLimit, LYRA_DEFAULT_emojiPickerLoadError, LYRA_DEFAULT_emojiPickerPeerMissing, LYRA_DEFAULT_emojiPickerSearchLabel, LYRA_DEFAULT_emojiPickerSearchPlaceholder } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_retry, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { EmojiPickerItem, EmojiPickerGroup };

const VIRTUALIZE_AT = 200;
// Only used while the probe boxes have no used size to read (the element is not laid out at all --
// `display: none`, a detached render). They mirror the shipped token defaults at a 16px root font
// size: 2.5rem, 0.125rem, and 2.5rem + 1rem.
const ITEM_SIZE_FALLBACK = 40;
const GAP_FALLBACK = 2;
const VIRTUAL_ROW_HEIGHT_FALLBACK = 56;
const MAX_VIRTUAL_COLUMNS = 9;

// The numeric keys are an implementation detail of the optional emojibase-backed loader, not
// consumer-authored group metadata. Provenance is tracked separately so a consumer group that
// happens to use key "0" still renders its caller-owned label verbatim.
const BUILT_IN_GROUP_LABEL_KEYS = {
  '0': 'emojiPickerGroupSmileysEmotion',
  '1': 'emojiPickerGroupPeopleBody',
  '2': 'emojiPickerGroupComponent',
  '3': 'emojiPickerGroupAnimalsNature',
  '4': 'emojiPickerGroupFoodDrink',
  '5': 'emojiPickerGroupTravelPlaces',
  '6': 'emojiPickerGroupActivities',
  '7': 'emojiPickerGroupObjects',
  '8': 'emojiPickerGroupSymbols',
  '9': 'emojiPickerGroupFlags',
} as const;

interface EmojiProjection {
  source: readonly EmojiPickerGroup[];
  query: string;
  locale: string;
  groups: readonly EmojiPickerGroup[];
  items: readonly EmojiPickerItem[];
}

const VIRTUAL_ROW_SYNC_SKIP_PROPS: ReadonlySet<PropertyKey> = new Set([
  'frame',
  'required',
  'label',
  'hint',
  'errorText',
  'labelDisplay',
  'labelPlacement',
  'searchPlaceholder',
  'accessibleLabel',
  'name',
  'defaultValue',
]);

const loadedGroupSnapshots = new WeakMap<object, readonly EmojiPickerGroup[]>();

/** Pixel geometry of the windowed layout, resolved from the three geometry custom properties. */
interface EmojiPickerGeometry {
  itemSize: number;
  gap: number;
  rowHeight: number;
}

/** One probe box's used inline size in CSS pixels, or `fallback` when it has no usable box yet. */
function probePixels(probe: HTMLElement, fallback: number, allowZero = false): number {
  // The *used* value (post-layout, minimum-clamped) rather than `getBoundingClientRect()` on
  // purpose: `inline-size`'s resolved value is in untransformed CSS pixels, the same space as the
  // `clientWidth`/`scrollTop` numbers this geometry is combined with. A rect is in transformed
  // viewport space, so a scaled ancestor would rescale the column count and row pitch relative to
  // the scroller they drive.
  const computed = probe.ownerDocument.defaultView?.getComputedStyle(probe);
  if (!computed) return fallback;
  const px = Number.parseFloat(computed.inlineSize);
  if (!Number.isFinite(px) || px < 0) return fallback;
  return px > 0 || allowZero ? px : fallback;
}

export interface LyraEmojiPickerEventMap {
  'lr-invalid': CustomEvent<null>;
  input: InputEvent;
  change: Event;
  blur: FocusEvent;
  focus: FocusEvent;
  /** Fired when an emoji is picked. `detail.value` is the picked glyph. */
  'lr-activate': CustomEvent<{ value: string }>;
  'lr-input': CustomEvent<{ value: string; previousValue: string }>;
  /** Fired when an emoji pick is committed. `detail.value` is the picked glyph. */
  'lr-change': CustomEvent<{ value: string; previousValue: string }>;
  /** Fired when the built-in emoji set fails to load; the picker offers a retry. */
  'lr-load-error': CustomEvent<{ error: unknown }>;
}

class EmojiPickerBase extends LyraElement<LyraEmojiPickerEventMap> {}

// Lowercased search text per item snapshot, shared by every picker rendering that snapshot.
const emojiHaystacks = new WeakMap<EmojiPickerItem, { locale: string; value: string }>();

/**
 * `<lr-emoji-picker>` — a searchable, keyboard-navigable, form-associated emoji picker. In the
 * same "zero/optional-peer dependency" spirit as `<lr-lite-chart>`/`<lr-heatmap>`: `groups` is
 * fully consumer-suppliable (this component ships no emoji data of its own), with an *optional*
 * convenience auto-loader for a default set — see `emoji-data-loader.ts` for
 * exactly what that covers.
 *
 * The auto-loader fails *closed and visibly*: when the optional `emoji-picker-element-data` peer
 * cannot be loaded, the grid renders a distinct localized `[part="load-error"]` surface in place of
 * the ordinary `[part="empty"]` message -- "Emoji are not available." when the peer is not
 * installed, "Could not load emoji." plus a `[part="load-retry"]` button when it is installed but
 * failed to load or validate -- so a skipped install is distinguishable at a glance from a
 * genuine zero-match search or a deliberate `groups = []` opt-out, and announces the same message
 * once through the document's shared assertive live region. Assigning `groups` afterwards clears
 * it. The auto-loader also picks the `emoji-picker-element-data` locale directory closest to
 * `effectiveLocale` (falling back to English for any locale the peer doesn't ship), so both each
 * emoji's accessible name and the search index follow the page's locale, not just the group
 * headings; a later locale change reloads it. This only applies to the built-in dataset -- a
 * consumer-supplied `groups` is never re-fetched or re-localized by this component.
 *
 * Keyboard model: the grid is a roving-tabindex listbox (a single Tab stop — only the active emoji
 * is tabbable). Arrow keys move the active option (Left/Right follow reading direction and swap
 * under RTL; Up/Down move by one visual row, measured from the live wrap layout), Home/End jump to
 * the first/last option, and Enter/Space picks. The search input doubles as a `role="combobox"`
 * over the same listbox: ArrowUp/ArrowDown navigate the options and Enter selects, while
 * ArrowLeft/ArrowRight and Home/End keep moving the text caret,
 * with `aria-activedescendant` tracking the active option. Composing keyboard events remain with
 * text editing and do not navigate or pick an emoji. Large data sets automatically window
 * their visible rows so scrolling does not create one button per supplied emoji in the DOM.
 * Replacing `groups` while an emoji option owns focus preserves that item when its object remains
 * present, otherwise focus moves to the nearest surviving option; search or external focus is
 * never pulled into the grid by a controlled collection update. Roving navigation to an
 * off-window option materializes its virtual row before transferring focus. Each explicit groups
 * assignment snapshots current item content, including reused source objects; earlier snapshots
 * remain frozen. Built-in headings follow live localization through filtering and windowed rows,
 * while caller-authored headings remain literal.
 *
 * Ships the same opt-in `label`/`hint`/`errorText` form-control chrome as `<lr-select>`/
 * `<lr-color-picker>` (props + matching named slots + `form-control`/`form-control-label`/`hint`/
 * `error` parts) — left unset, the chrome stays hidden. When `label` (or the `label` slot) is set
 * and `aria-label`/`accessibleLabel` is not, the grid's accessible name switches from the
 * localized default to `aria-labelledby` pointing at the visible label, mirroring
 * `<lr-checkbox-group>`'s identical `accessibleLabel`-wins-over-`aria-labelledby` precedence.
 * Removing a chrome text attribute hides its empty chrome and restores the empty default.
 * Host `aria-describedby` references describe the value-owning listbox before local error/hint
 * guidance; search retains its separate description ownership. Form reset clears interaction
 * state and restores the default value while required and custom validity constraints remain.
 *
 * `disabled` (from the `FormAssociated` mixin) gates every self-rendered interactive
 * sub-control — the search input and every emoji button — not just one of them.
 *
 * Component-scoped theme inputs remain undeclared on the host, so values inherited from an
 * ancestor theme wrapper override the active size tier. A value set directly on the picker still
 * wins through normal custom-property inheritance.
 *
 * Admission retains at most 64 groups, 20,000 emoji items total and 64 shortcodes per item. Input loss is disclosed through the limit part.
 *
 * @customElement lr-emoji-picker
 * @event input - Native `InputEvent` emitted in the host's current owner realm after a user pick.
 * @event change - Native commit `Event` emitted in the host's current owner realm with `input`.
 * @event lr-activate - An emoji was activated, including a repeat pick. `detail: { value }`.
 * @event lr-input - An emoji was picked, including a repeat selection. `detail: { value, previousValue }`.
 * @event lr-change - An emoji pick was committed. `detail: { value, previousValue }`.
 * @event lr-load-error - The built-in emoji set failed to load. `detail: { error }` carries the underlying load failure. A retry button reloads it.
 * @event blur - Native owner-realm `FocusEvent` relayed from the internal search input.
 * @event focus - Native owner-realm `FocusEvent` relayed from the internal search input.
 * @event lr-invalid - The emoji picker failed a validity check. Cancelable — preventing this
 *   alias also prevents the native `invalid` event that produced it.
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot error - Custom error content.
 * @csspart limit - Localized notice when input admission omits catalog data.
 * @csspart form-control - The outer wrapper around label, base, error and hint.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Font-size floor of the editable text
 *   surface under a coarse or hover-less pointer, which stops mobile Safari zooming on focus. `0px`
 *   disables it.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=inherit] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=var(--lr-color-text)] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @csspart form-control-label - The visible label.
 * @csspart base - The wrapper around the search input and grid.
 * @csspart search - The search/filter `<input>` (`role="combobox"` over the grid).
 * @csspart search-wrapper - The row wrapper around `search` and `search-clear`.
 * @csspart search-clear - The button that clears the search field, replacing the native
 *   search-cancel glyph suppressed by this field's own reset; rendered only while it has a value.
 * @csspart grid - The keyboard-navigable emoji grid. It scrolls only in the block axis and clips
 *   inline overflow, avoiding a second scrollbar when the allocation is narrower than one option.
 * @csspart group-label - Each group's heading, rendered above its emojis.
 * @csspart emoji - Each emoji's own `<button>`; its box and glyph both scale with the `size`
 *   property (`--lr-emoji-picker-item-size`/`-glyph-size`), while its interactive box remains
 *   floored at the shared `--lr-icon-button-size`.
 * @csspart empty - The empty-state message, shown when the search matches nothing or a consumer
 *   deliberately opted out with `groups = []`.
 * @csspart load-error - The peer-load failure surface, shown in place of `empty` when the optional
 *   `emoji-picker-element-data` peer was consulted and did not resolve. It never appears for a
 *   zero-match search or a deliberate `groups = []`, and a later `groups` assignment clears it. The
 *   same message is announced once through the shared light-DOM assertive sink rather than through
 *   a shadow-root `role="alert"`, which announces unreliably.
 * @csspart load-retry - The Retry button shown beside a failed built-in emoji load. It is not shown
 *   when the peer is not installed, where retrying cannot succeed.
 * @csspart virtual-spacer - The full-height scroll spacer that gives the grid its scrollbar while
 *   only the visible rows exist in the DOM. Rendered on the windowed path only.
 * @csspart virtual-row - One windowed row, absolutely positioned at the `--lr-emoji-picker-row-height`
 *   pitch. Rendered on the windowed path only.
 * @csspart virtual-label - The `aria-hidden` placeholder that reserves a row's group-label band when
 *   that row has no label, keeping every row the same height. Rendered on the windowed path only.
 * @csspart virtual-items - The flex row holding one windowed row's emoji buttons.
 * @csspart hint - The hint message.
 * @csspart error - The error message.
 * @cssprop [--lr-emoji-picker-item-size=var(--lr-icon-button-size)] - Each emoji button's box.
 *   Floored at the shared `--lr-icon-button-size`; small size tiers scale the glyph without
 *   shrinking the interactive target.
 * @cssprop [--lr-emoji-picker-glyph-size=var(--lr-font-size-lg)] - Font size of the emoji glyph,
 *   scaled by the `size` property to keep the glyph proportional to the item box.
 * @cssprop [--lr-emoji-picker-grid-max-height=var(--lr-size-16rem)] - Maximum block size of the
 *   scrolling emoji grid.
 * @cssprop [--lr-emoji-picker-gap=var(--lr-space-2xs)] - Gap between emoji within a windowed row.
 * @cssprop [--lr-emoji-picker-control-gap=var(--lr-space-xs)] - Gap between field sections.
 * @cssprop [--lr-emoji-picker-search-clear-gap=var(--lr-space-xs)] - Gap between the search
 *   field and the clear button inside `search-wrapper`.
 * @cssprop [--lr-emoji-picker-radius=var(--lr-radius)] - Outer picker corner radius.
 * @cssprop [--lr-emoji-picker-padding=var(--lr-space-s)] - Padding of the picker surface
 *   (`[part="base"]`). `frame="plain"` reads it too, with `0` as its fallback.
 * @cssprop [--lr-emoji-picker-bg=var(--lr-color-surface)] - Background of the picker surface.
 *   `frame="plain"` still paints transparent.
 * @cssprop [--lr-emoji-picker-border-color=var(--lr-color-border)] - Border color of the picker
 *   surface. `frame="plain"` draws no border.
 * @cssprop [--lr-emoji-picker-item-radius=var(--lr-radius-xs)] - Search and emoji corner radius.
 * @cssprop [--lr-emoji-picker-search-border-color=var(--lr-color-border)] - Resting search border
 * color, independent of the hover color below.
 * @cssprop [--lr-emoji-picker-search-fill=var(--lr-color-surface)] - Resting search background.
 * @cssprop [--lr-emoji-picker-search-hover-border-color=var(--lr-color-brand)] - Search hover border.
 * @cssprop [--lr-form-control-focus-shadow=none] - The shared field focus halo, painted as a
 * `box-shadow` on the search field while it is focused. One name for every field-shaped control in
 * the library, so a halo is configured once rather than per component. Additive: the focus outline
 * is the accessibility answer to focus and is never replaced by it.
 * @cssprop [--lr-emoji-picker-search-min-height=auto] - Minimum row height of the filter field,
 *   for matching it to a themed search field of a chosen density tier. Point it at
 *   `--lr-form-control-height-s` (or any tier of that ladder) to line the picker's own field up
 *   with the rest of an application's controls. `size` does not drive it: on this component `size`
 *   scales the emoji glyph and item box, not the form-control ladder.
 * @cssprop [--lr-emoji-picker-search-font-size=inherit] - Text size of the filter field.
 * @cssprop [--lr-emoji-picker-search-padding-inline=var(--lr-space-s)] - Inline gutter of the
 *   filter field.
 * @cssprop [--lr-emoji-picker-search-padding-block=var(--lr-space-xs)] - Block gutter of the filter
 *   field.
 * @cssprop [--lr-emoji-picker-row-height=calc(var(--lr-emoji-picker-item-size) + var(--lr-space-l))] -
 *   One windowed row's height. Must stay at or above the item size plus the group-label band, or
 *   consecutive absolutely-positioned rows overlap.
 * @cssprop [--lr-emoji-picker-hover-bg=var(--lr-emoji-picker-active-bg,var(--lr-color-brand-quiet))]
 *   - Pointer-hover background. The legacy `--lr-emoji-picker-active-bg` remains its fallback.
 * @cssprop [--lr-emoji-picker-keyboard-active-bg=var(--lr-emoji-picker-active-bg,var(--lr-color-brand-quiet))]
 *   - Roving keyboard/pointer-active background.
 * @cssprop [--lr-emoji-picker-selected-bg=var(--lr-color-brand-quiet)] - Committed-value background.
 * @cssprop [--lr-emoji-picker-selected-color=var(--lr-color-text)] - Committed-value foreground.
 * @cssprop [--lr-emoji-picker-selected-outline-color=var(--lr-color-brand)] - Outline color for
 *   the committed selection.
 * @cssprop [--lr-emoji-picker-pressed-bg=color-mix(...)] - Pointer-pressed background.
 * @cssprop [--lr-emoji-picker-pressed-outline-color=var(--lr-color-brand)] - Outline color while
 *   an emoji button is being pointer-pressed.
 * @cssprop [--lr-emoji-picker-keyboard-active-outline-color=var(--lr-color-brand)] - Outline color
 *   for the roving keyboard-active emoji.
 * @cssprop [--lr-emoji-picker-active-bg=var(--lr-color-brand-quiet)] - Compatibility fallback
 *   background for hover and roving-active states.
 * @cssprop [--lr-form-control-required-content=' *'] - The required marker appended to
 *   `form-control-label` while `required` is set. Set it to `''` to suppress the marker, or to any
 *   other quoted string (`' (required)'`, a localized word) to replace it.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required-marker color,
 *   themeable independently of error text and invalid borders.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 *   required marker.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then
 *   track) honored by the `grid` scroll container; set on `:root` or any ancestor to retune every internal scroll container.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width honored by the
 *   `grid` scroll container; set on `:root` or any ancestor to retune every internal scroll container.
 * @cssprop [--lr-theme-scrollbar-gutter=stable] - Opt-in theme-level scrollbar gutter honored by the
 *   `grid` scroll container, which otherwise keeps a stable gutter.
 * @cssprop --lr-form-control-height - Field height the `label-placement="start"` label aligns its first line with.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set. Style with `lr-emoji-picker:state(required)`.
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
export class LyraEmojiPicker extends FormAssociated(EmojiPickerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    emojiPickerEmpty: LYRA_DEFAULT_emojiPickerEmpty,
    emojiPickerGridLabel: LYRA_DEFAULT_emojiPickerGridLabel,
    emojiPickerGroupActivities: LYRA_DEFAULT_emojiPickerGroupActivities,
    emojiPickerGroupAnimalsNature: LYRA_DEFAULT_emojiPickerGroupAnimalsNature,
    emojiPickerGroupComponent: LYRA_DEFAULT_emojiPickerGroupComponent,
    emojiPickerGroupFlags: LYRA_DEFAULT_emojiPickerGroupFlags,
    emojiPickerGroupFoodDrink: LYRA_DEFAULT_emojiPickerGroupFoodDrink,
    emojiPickerGroupObjects: LYRA_DEFAULT_emojiPickerGroupObjects,
    emojiPickerGroupPeopleBody: LYRA_DEFAULT_emojiPickerGroupPeopleBody,
    emojiPickerGroupSmileysEmotion: LYRA_DEFAULT_emojiPickerGroupSmileysEmotion,
    emojiPickerGroupSymbols: LYRA_DEFAULT_emojiPickerGroupSymbols,
    emojiPickerGroupTravelPlaces: LYRA_DEFAULT_emojiPickerGroupTravelPlaces,
    emojiPickerGroupUnknown: LYRA_DEFAULT_emojiPickerGroupUnknown,
    emojiPickerInputLimit: LYRA_DEFAULT_emojiPickerInputLimit,
    emojiPickerLoadError: LYRA_DEFAULT_emojiPickerLoadError,
    emojiPickerPeerMissing: LYRA_DEFAULT_emojiPickerPeerMissing,
    emojiPickerSearchLabel: LYRA_DEFAULT_emojiPickerSearchLabel,
    emojiPickerSearchPlaceholder: LYRA_DEFAULT_emojiPickerSearchPlaceholder,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    retry: LYRA_DEFAULT_retry,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, sizes, styles];

  private _groups: readonly EmojiPickerGroup[] = Object.freeze([]);
  private readonly itemSnapshots = new WeakMap<object, EmojiPickerItem>();
  private builtInGroups = new WeakSet<EmojiPickerGroup>();
  private groupsWereSet = false;
  // Set around the auto-loader's own `this.groups = loaded` assignment below so the setter can
  // tell "the built-in loader just applied a result" apart from a genuine consumer assignment --
  // only the latter should ever set `groupsWereSet` and permanently retire the auto-loader.
  private applyingBuiltInGroups = false;
  // The resolved `effectiveLocale` the built-in auto-loaded dataset currently reflects (or is
  // in flight for), so a later locale change can trigger exactly one reload of the built-in data
  // without re-fetching on every unrelated re-render or reconnect at the same locale.
  private builtInGroupsLocale?: string;
  private pendingGroupsLoad?: symbol;
  /** The third state `groups` alone cannot express: the optional `emoji-picker-element-data` peer
   *  was consulted and did not resolve, as opposed to "not loaded yet" or "loaded, and empty".
   *  `'missing'`: the peer is not installed (nothing to retry); `'failed'`: it did not load. */
  @state() private peerLoadFailure?: OptionalPeerFailure;
  /** Live regions for the peer-load failure (assertive) and the admission-limit notice (polite).
   *  A shadow-root `role="alert"` is unreliable, so messages go through the document's shared
   *  light-DOM sinks -- the same channel `<lr-combobox>` uses for its own `sourceFailed`
   *  announcement. */
  private readonly announcements = new AnnouncementSinkController(this);

  /** The full, ungrouped data set to search/render. Consumer-supplied — this component ships no
   *  emoji data of its own. Leaving the property unset allows the optional convenience loader to
   *  provide defaults; explicitly assigning `[]` opts out and renders only the search input and
   *  empty state. Admission retains at most 64 groups, 20,000 emoji items total, and 64 shortcodes
   *  per item. Input loss is disclosed through the limit part. See `emoji-data-loader.ts` for the loader contract. */
  @property({ attribute: false })
  get groups(): readonly EmojiPickerGroup[] {
    return this._groups;
  }
  set groups(value: readonly EmojiPickerGroup[]) {
    const old = this._groups;
    const focused = shadowFocusTarget(this) as HTMLElement | null;
    const focusedIndex = Number(focused?.dataset?.['index']);
    this.pendingGridFocus =
      typeof focused?.getAttribute === 'function' &&
      focused.getAttribute('part')?.split(/\s+/).includes('emoji') && Number.isInteger(focusedIndex)
        ? { item: this.focusedGridItem ?? this.flatItems[focusedIndex], index: focusedIndex, keepsFocus: captureFocusContinuity(this) }
        : undefined;
    if (!this.applyingBuiltInGroups) this.groupsWereSet = true;
    // A consumer assignment always supersedes a failed auto-load, including a deliberate `[]`
    // opt-out: from here on the empty grid is the consumer's decision, not a missing install.
    this.peerLoadFailure = undefined;
    // Every public assignment is caller-owned, even if it reuses an array previously returned by
    // the optional loader. Only connectedCallback's successful private load restores provenance.
    this.builtInGroups = new WeakSet<EmojiPickerGroup>();
    const replacements = new Map<EmojiPickerItem, EmojiPickerItem>();
    const shared = this.applyingBuiltInGroups ? loadedGroupSnapshots.get(value) : undefined;
    this._groups = shared ?? snapshotEmojiGroups(value, this.itemSnapshots, replacements);
    this.inputLimited = groupSnapshotLimits.get(this._groups) ?? false;
    if (this.applyingBuiltInGroups && !shared) loadedGroupSnapshots.set(value, this._groups);
    if (this.pendingGridFocus?.item) {
      this.pendingGridFocus.item = replacements.get(this.pendingGridFocus.item) ?? this.pendingGridFocus.item;
    }
    this.requestUpdate('groups', old);
  }

  /** Accessible name forwarded from the host to the internal emoji listbox. Omission falls back
   *  to the visible label or localized default; an explicitly empty host attribute stays empty. */
  @property({ attribute: 'aria-label', converter: declaredDefaultConverter('') }) accessibleLabel = '';

  /** Visible placeholder of the search field. `undefined` (the default) uses the localized
   *  `emojiPickerSearchPlaceholder` string; a blank value, or a blank localized string, falls back
   *  to the search field's accessible name (`emojiPickerSearchLabel`) so the field never renders as
   *  an unlabeled empty box. It never changes that accessible name. */
  @property({ attribute: 'search-placeholder', converter: optionalStringConverter }) searchPlaceholder?: string;

  /** Visual size — scales the emoji glyph and preferred item box while keeping the interactive
   *  target floored at `--lr-icon-button-size`; not pixel-matched to `lr-input`'s row-height scale. The Web Awesome / Shoelace spellings
   *  `small`/`medium`/`large` are accepted for `s`/`m`/`l`, so a migration is a tag rename with no
   *  attribute rewrite. */
  @property({ reflect: true, converter: requiredSizeConverter }) size: LyraSize = 'm';
  /** Container treatment — the shared `frame` vocabulary, not a fill. `'card'` (the default) keeps
   *  the padded, filled, bordered picker surface; `'plain'` removes the background and border
   *  and drops the padding (still settable through
   *  `--lr-emoji-picker-padding`), for a picker placed inside a surface that already frames it, such
   *  as an `lr-popover`, a card or a drawer, so only one frame is drawn. */
  @property({ reflect: true, converter: frameConverter }) frame: LyraFrame = 'card';

  /** Visible label content, rendered above the search/grid. Empty (the default) renders no label
   *  chrome at all -- see the class doc above for the full label/hint/error contract. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually; hint, error and required semantics are unaffected. Reflected so styles
   * and `[label-display]` selectors match.
   * @attr label-display
   * @default 'visible'
   */
  @property({ attribute: 'label-display', reflect: true, useDefault: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';
  /** Supporting text rendered below the search/grid. */
  @property({ converter: declaredDefaultConverter('') }) hint = '';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';
  /** Validation-error text rendered below the hint. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';

  private readonly slotPresence = new SlotPresenceController(this);
  /** The shared interaction flag behind `:state(user-valid|user-invalid)`: a blur that leaves the
   *  picker, a pick, `reportValidity()` or a submit attempt. `aria-invalid` waits for the same flag,
   *  so the two never disagree. */
  private get touched(): boolean {
    return this.hasInteracted;
  }

  protected override interactionChanged(): void {
    super.interactionChanged();
    this.requestUpdate();
  }

  /** A focused emoji that a re-render removed blurs with no user turn; only a blur from a target
   *  that is still in the document counts. */
  protected override countsAsInteraction(event: Event): boolean {
    return event.type !== 'focusout' || !this.updatingFocus;
  }

  /** Set while this element renders or repairs its own focus: a blur caused by a re-render
   *  removing the focused emoji, or by the grid handing focus back, is no user turn. */
  private updatingFocus = false;

  protected override update(changed: PropertyValues): void {
    this.updatingFocus = true;
    try {
      super.update(changed);
    } finally {
      this.updatingFocus = false;
    }
  }

  private readonly labelId = 'emoji-picker-label';

  /** Injectable loader seam -- overridden directly by tests with a synchronous fake instead of
   *  needing the real `emoji-picker-element-data` package to load in the test browser (mirrors
   *  `LyraPdfViewer`'s `loadLibrary` field / `LyraQrCode`'s `loadLibrary` field). Receives the
   *  picker's current `effectiveLocale` so the default (`loadEmojiDataOutcomeCached`) can load the
   *  matching locale directory of the optional peer. */
  private loadGroups: (locale: string) => Promise<EmojiPickerGroup[] | EmojiDataLoadFailure | null> =
    loadEmojiDataOutcomeCached;


  override connectedCallback(): void {
    super.connectedCallback();
    // Re-arms the geometry sensor after a reconnect; the cache is deliberately kept across the
    // disconnect, so the first delivery here still re-renders if the tokens moved while detached.
    this.observeGeometryProbe();
    this.syncGridObserver();
    // Cached data can resolve before hydration adopts the server grid. updated() loads it afterwards.
    if (!this.hydratingRender) this.loadBuiltInGroups();
  }

  /** Auto-loads the built-in dataset for the current `effectiveLocale` -- only while the consumer
   *  hasn't already supplied `groups` directly (an explicit `groups`, even an empty array set
   *  intentionally, always wins, matching the "consumer-supplied data takes precedence over any
   *  built-in default" convention this library uses elsewhere, e.g. `<lr-lite-chart>`'s
   *  `pointText`), and only while it hasn't already loaded (or isn't already loading) that same
   *  locale, so this is safe to call from both `connectedCallback()` and every `updated()` cycle:
   *  a later `effectiveLocale` change re-triggers exactly one reload of the built-in data. */
  private loadBuiltInGroups(): void {
    if (!this.isConnected || this.groupsWereSet) return;
    const locale = this.effectiveLocale;
    if (this.builtInGroupsLocale === locale) return;
    this.builtInGroupsLocale = locale;
    const request = this.pendingGroupsLoad = Symbol();
    // A loader that throws synchronously or rejects is a failed load, never an unhandled rejection.
    let pending: Promise<EmojiPickerGroup[] | EmojiDataLoadFailure | null>;
    try {
      pending = Promise.resolve(this.loadGroups(locale));
    } catch (error) {
      this.applyBuiltInLoad(request, null, error);
      return;
    }
    void pending.then(
      (loaded) => this.applyBuiltInLoad(request, loaded),
      (error: unknown) => this.applyBuiltInLoad(request, null, error),
    );
  }

  private applyBuiltInLoad(
    request: symbol,
    loaded: EmojiPickerGroup[] | EmojiDataLoadFailure | null,
    caughtError?: unknown,
  ): void {
    if (this.pendingGroupsLoad !== request) return;
    this.pendingGroupsLoad = undefined;
    if (this.groupsWereSet) return;
    // A failed reload must retire the previous locale's rows so Retry is reachable. A failed first
    // load has none, and an assignment before hydration would discard the server markup.
    if (Array.isArray(loaded) || this._groups.length > 0) {
      this.applyingBuiltInGroups = true;
      try {
        this.groups = Array.isArray(loaded) ? loaded : [];
      } finally {
        this.applyingBuiltInGroups = false;
      }
    }
    if (!Array.isArray(loaded)) {
      // Fail closed and SAY so.
      // A bare `null` (an injected loader without a reason) is a failed load.
      const reason = loaded?.reason ?? 'failed';
      this.peerLoadFailure = reason;
      this.announcePeerLoadFailure();
      const error = caughtError !== undefined
        ? caughtError
        : (loaded ? emojiDataLoadError(loaded) : undefined) ??
          new Error(reason === 'missing' ? 'Emoji data peer is not installed' : 'Could not load emoji data');
      this.emit('lr-load-error', { error });
      return;
    }
    this.builtInGroups = new WeakSet(this._groups);
  }

  private retryLoad = (): void => {
    if (isLiveDisabled(this) || this.groupsWereSet || !this.peerLoadFailure) return;
    // Retry unmounts itself with the failure surface; keep keyboard focus inside the picker.
    if (shadowFocusTarget(this) === this.renderRoot.querySelector('[part="load-retry"]')) this.searchEl?.focus();
    this.peerLoadFailure = undefined;
    this.builtInGroupsLocale = undefined;
    this.loadBuiltInGroups();
  };

  @state() private queryText = '';

  // Deliberately non-reactive: arrow keys retarget the active option many times
  // a second, and a reactive property here would re-render the entire (potentially ~2000-button)
  // grid on every step. `setActiveIndex()` patches only the affected buttons imperatively instead;
  // the `live()` bindings in `render()` reconcile the template against that imperative state
  // whenever a real re-render (a query/groups change) happens.
  private activeIndex = 0;
  private focusedGridItem?: EmojiPickerItem;
  private pendingGridFocus?: { item?: EmojiPickerItem; index: number; keepsFocus: () => boolean; preserveScroll?: boolean };

  /** The large-data path keeps only visible rows in the DOM via a recycled row pool. */
  private virtualScrollTop = 0;
  private cachedGridWidth?: number;
  private cachedGridHeight?: number;
  private wasVirtualized = false;
  /** @renderController EmojiVirtualRowPool */
  private readonly virtualPool = new EmojiVirtualRowPool(this);
  private cancelVirtualBatch?: () => void;
  private pendingVirtualSampleScroll = false;
  private pendingVirtualPostSync = false;
  private readonly scrollFrame = new OwnedFrame(this);
  private readonly geometryFrame = new OwnedFrame(this);
  private observedGrid?: HTMLElement;
  private readonly gridResizeObserver = new OwnedResizeObserver(this, (entries) => this.onGridResize(entries));
  private geometryProbe?: { root: HTMLElement; item: HTMLElement; gap: HTMLElement; row: HTMLElement };
  private geometryCache?: EmojiPickerGeometry;
  private liveGeometryReady = false;
  private readonly geometryObserver = new OwnedResizeObserver(this, () => this.onGeometryResize());
  private geometryObserverRoot?: HTMLElement;

  @query('[part="search"]') private searchEl?: HTMLInputElement;

  /** Moves focus to the search combobox while the form control is enabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.searchEl?.focus(options);
  }

  /** Blurs the currently focused owned search or emoji target, including a nested shadow owner. */
  override blur(): void {
    const active = deepActiveElementIn(this.isConnected ? this.shadowRoot : null);
    if (active && typeof (active as HTMLElement).blur === 'function') {
      (active as HTMLElement).blur();
    }
  }

  /** Activates the live search control while the form control is enabled. */
  override click(): void {
    if (!isLiveDisabled(this) && !deferClick(this)) this.searchEl?.click();
  }

  private readonly gridId = 'emoji-picker-grid';
  /** Host `aria-describedby` describes the value-owning listbox. */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part="grid"]'),
  );

  /** Restores the default value; the shared reset also clears the interaction flag behind
   *  `:state(user-*)` and `aria-invalid`. */
  override formResetCallback(): void {
    super.formResetCallback();
  }

  private renderedItems?: readonly EmojiPickerItem[];
  private projectionCache?: EmojiProjection;
  private rowCache?: { projection: EmojiProjection; columns: number; rows: VirtualEmojiRow[] };

  private haystackFor(item: EmojiPickerItem): string {
    const locale = this.effectiveLocale;
    let cached = emojiHaystacks.get(item);
    if (cached === undefined || cached.locale !== locale) {
      cached = {
        locale,
        value: caseFold([item.name, ...(item.shortcodes ?? [])].join(' '), locale),
      };
      emojiHaystacks.set(item, cached);
    }
    return cached.value;
  }

  private projection(): EmojiProjection {
    const locale = this.effectiveLocale;
    const query = caseFold(this.queryText.trim(), locale);
    const cached = this.projectionCache;
    if (cached?.source === this._groups && cached.query === query && cached.locale === locale) {
      return cached;
    }
    const groups = query
      ? this._groups
          .map((group) => {
            const filtered = {
              ...group,
              emojis: group.emojis.filter((item) => this.haystackFor(item).includes(query)),
            };
            if (this.builtInGroups.has(group)) this.builtInGroups.add(filtered);
            return filtered;
          })
          .filter((group) => group.emojis.length > 0)
      : this._groups;
    const items = query ? groups.flatMap((group) => group.emojis) : sharedUnfilteredItems(this._groups);
    const next = { source: this._groups, query, locale, groups, items };
    this.projectionCache = next;
    return next;
  }

  private get filteredGroups(): readonly EmojiPickerGroup[] {
    return this.projection().groups;
  }

  private get flatItems(): readonly EmojiPickerItem[] {
    return this.projection().items;
  }

  private get isVirtualized(): boolean {
    return this.flatItems.length >= VIRTUALIZE_AT;
  }

  /**
   * The windowed layout's pixel geometry. `getComputedStyle(host).getPropertyValue('--x')` hands
   * back a custom property's *computed token stream* (`2.5rem`, `calc(2.5rem + 1rem)`) and never a
   * pixel length, so parsing it reads a `rem` value's leading number as pixels and cannot read a
   * `calc()` at all. Measuring the probe boxes the stylesheet sizes from those same tokens makes
   * the browser do the unit math instead, for every unit `calc()` included.
   *
   * Measured at most once per geometry change, not per frame: the result is cached, and the probe
   * boxes themselves are the invalidation signal (see `observeGeometryProbe`).
   */
  private geometry(): EmojiPickerGeometry {
    if (this.geometryCache) return this.geometryCache;
    const probe = this.geometryProbe;
    if (!probe) {
      return { itemSize: ITEM_SIZE_FALLBACK, gap: GAP_FALLBACK, rowHeight: VIRTUAL_ROW_HEIGHT_FALLBACK };
    }
    // A zero gap is a legitimate value; a zero item size or row height is not (it would divide the
    // scroll offset by zero), so those fall back instead.
    this.geometryCache = {
      itemSize: probePixels(probe.item, ITEM_SIZE_FALLBACK),
      gap: probePixels(probe.gap, GAP_FALLBACK, true),
      rowHeight: probePixels(probe.row, VIRTUAL_ROW_HEIGHT_FALLBACK),
    };
    return this.geometryCache;
  }

  /** Resolves first-render geometry in a browser-only mount. The permanent probe is emitted by
   * `render()` so SSR and hydration own the same declarative nodes; this temporary box exists only
   * long enough to cache used pixels before the first browser render, then is removed. */
  private syncGeometryProbe(): void {
    if (this.geometryProbe || !this.isVirtualized || !this.ownerDocument) return;
    const makeProbe = (name: string): HTMLDivElement => {
      const probe = this.ownerDocument.createElement('div');
      probe.dataset['probe'] = name;
      return probe;
    };
    const root = makeProbe('root');
    root.setAttribute('aria-hidden', 'true');
    const item = makeProbe('item');
    const gap = makeProbe('gap');
    const row = makeProbe('row');
    root.append(item, gap, row);
    this.renderRoot.append(root);
    this.geometryProbe = { root, item, gap, row };
    // Force and retain used geometry while the temporary boxes participate in layout; render()
    // consumes this cache after the boxes have been removed.
    this.geometry();
    root.remove();
    this.geometryProbe = undefined;
  }

  /** Adopts render()'s permanent declarative probe after the update and arms its invalidation
   * observer. On hydration, a non-default CSS override corrects on the next animation frame so the
   * server-owned tree has already completed its identity-preserving first reuse pass. Non-virtualized
   * pickers skip reading computed styles until they actually enter the windowed path. */
  private bindRenderedGeometryProbe(): void {
    const root = this.renderRoot?.querySelector<HTMLElement>('[data-probe="root"]');
    const item = root?.querySelector<HTMLElement>('[data-probe="item"]');
    const gap = root?.querySelector<HTMLElement>('[data-probe="gap"]');
    const row = root?.querySelector<HTMLElement>('[data-probe="row"]');
    if (!root || !item || !gap || !row) return;
    if (!this.isVirtualized) {
      this.geometryProbe = { root, item, gap, row };
      this.liveGeometryReady = true;
      this.resetGeometryObserver();
      return;
    }
    if (this.geometryProbe?.root === root && this.liveGeometryReady) {
      this.observeGeometryProbe();
      return;
    }
    const prior = this.geometryCache ?? {
      itemSize: ITEM_SIZE_FALLBACK,
      gap: GAP_FALLBACK,
      rowHeight: VIRTUAL_ROW_HEIGHT_FALLBACK,
    };
    this.geometryProbe = { root, item, gap, row };
    this.geometryCache = undefined;
    const next = this.geometry();
    this.liveGeometryReady = true;
    this.observeGeometryProbe();
    // Focus setup can cache the grid width before the first resize notification. Reflow the
    // server's single-column rows even when the probe already matched the default geometry.
    if (
      this.ssrHydratedVirtual ||
      prior.itemSize !== next.itemSize ||
      prior.gap !== next.gap ||
      prior.rowHeight !== next.rowHeight
    ) {
      this.geometryFrame.schedule(() => {
        if (this.isVirtualized) this.syncVirtualRows();
      });
    }
  }

  /** The probe boxes double as the change sensor: anything that can move the geometry -- a token
   *  override applied after the first render, a theme swap, a root/host font-size change feeding a
   *  `rem`/`em` value -- resizes them, so the cached pixels are re-derived exactly when they can
   *  actually differ, with no per-frame reads. */
  private observeGeometryProbe(): void {
    const probe = this.geometryProbe;
    if (!probe || !this.isConnected || this.geometryObserverRoot === probe.root) return;
    this.resetGeometryObserver();
    this.geometryObserverRoot = probe.root;
    this.geometryObserver.observe(probe.item);
    this.geometryObserver.observe(probe.gap);
    this.geometryObserver.observe(probe.row);
  }

  private resetGeometryObserver(): void {
    this.geometryObserver.clear();
    this.geometryObserverRoot = undefined;
  }

  private onGeometryResize = (): void => {
    const previous = this.geometryCache;
    this.geometryCache = undefined;
    if (!previous) return; // nothing has been rendered against the stale numbers yet
    const next = this.geometry();
    if (next.itemSize === previous.itemSize && next.gap === previous.gap && next.rowHeight === previous.rowHeight) {
      return;
    }
    if (this.isVirtualized) this.syncVirtualRows();
  };

  private onGridResize(entries: readonly ResizeObserverEntry[]): void {
    const rect = entries[0]!.contentRect;
    const nextWidth = Math.round(rect.width);
    const nextHeight = Math.round(rect.height);
    const widthChanged = nextWidth > 0 && nextWidth !== this.cachedGridWidth;
    const heightChanged = nextHeight > 0 && nextHeight !== this.cachedGridHeight;
    if (!widthChanged && !heightChanged) return;
    if (nextWidth > 0) this.cachedGridWidth = nextWidth;
    if (nextHeight > 0) this.cachedGridHeight = nextHeight;
    if (this.isVirtualized) this.syncVirtualRows();
  }

  /**
   * Localizes only groups whose object identity came from the built-in loader. A built-in group
   * whose numeric id isn't in `BUILT_IN_GROUP_LABEL_KEYS` (none exist in the emojibase dataset
   * shipped today, ids 0-9 are all mapped -- but a future dataset update could add one) still gets
   * a localized heading via the generic `emojiPickerGroupUnknown` key rather than the loader's own
   * `group.label`, which is a plain, unlocalized placeholder meant only for a caller who consumes
   * `loadEmojiData()` directly without going through this component's rendering.
   */
  private groupLabel(group: EmojiPickerGroup): string {
    if (!this.builtInGroups.has(group)) {
      // An explicitly empty label opts out of the visible heading; whitespace does not. A blank
      // consumer label is named by its own key: the built-in table describes loader ids only.
      const custom = group.label === '' ? '' : normalizeLabel(group.label);
      return custom ?? this.localize('emojiPickerGroupUnknown', undefined, { group: group.key });
    }
    return Object.hasOwn(BUILT_IN_GROUP_LABEL_KEYS, group.key)
      ? this.localize(BUILT_IN_GROUP_LABEL_KEYS[group.key as keyof typeof BUILT_IN_GROUP_LABEL_KEYS])
      : this.localize('emojiPickerGroupUnknown', undefined, { group: group.key });
  }

  private virtualRows(): VirtualEmojiRow[] {
    const projection = this.projection();
    const columns = this.columnsPerRow();
    if (this.rowCache?.projection === projection && this.rowCache.columns === columns) {
      return this.rowCache.rows;
    }
    const rows = projection.query
      ? buildVirtualRows(projection.groups, columns)
      : sharedUnfilteredVirtualRows(projection.source, columns);
    this.rowCache = { projection, columns, rows };
    return rows;
  }

  private optionButtons(): HTMLButtonElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
  }

  /** Selection is the committed form value; roving focus/hover is a separate active projection. */
  private get selectedIndex(): number {
    if (!this.value) return -1;
    return this.flatItems.findIndex((item) => item.emoji === this.value);
  }

  private syncSelectedProjection(): void {
    const selectedIndex = this.selectedIndex;
    for (const button of this.optionButtons()) {
      button.setAttribute(
        'aria-selected',
        Number(button.dataset['index']) === selectedIndex ? 'true' : 'false',
      );
    }
  }

  /** Options per windowed row, from the grid's cached live width and the resolved item geometry. */
  private columnsPerRow(): number {
    let width = this.cachedGridWidth;
    if (width === undefined && this.liveGeometryReady) {
      const grid = this.renderRoot?.querySelector<HTMLElement>('[part="grid"]');
      if (grid) {
        width = grid.clientWidth;
        if (width > 0) this.cachedGridWidth = width;
        if (grid.clientHeight > 0) this.cachedGridHeight = grid.clientHeight;
      }
    }
    const { itemSize, gap } = this.geometry();
    return Math.min(MAX_VIRTUAL_COLUMNS, Math.max(1, Math.floor((Math.max(width ?? 0, itemSize) + gap) / (itemSize + gap))));
  }

  /** The option one visual row before (`-1`) or after (`1`) the active one, keeping its column
   *  where that row is long enough; `undefined` on the first/last row. Each group starts its own
   *  row, so rows differ in length: windowed rows come from the row model, the regular grid from
   *  its live wrap layout. */
  private rowNeighbor(step: -1 | 1): number | undefined {
    if (this.isVirtualized) {
      const rows = this.virtualRows();
      const at = findVirtualRowIndex(rows, this.activeIndex);
      const row = rows[at];
      const next = rows[at + step];
      if (!row || !next) return undefined;
      return next.startIndex + Math.min(this.activeIndex - row.startIndex, next.items.length - 1);
    }
    const lines: number[][] = [];
    let top: number | undefined;
    this.optionButtons().forEach((button, index) => {
      if (button.offsetTop !== top) {
        top = button.offsetTop;
        lines.push([]);
      }
      lines.at(-1)!.push(index);
    });
    const at = lines.findIndex((line) => line.includes(this.activeIndex));
    const line = lines[at];
    const next = lines[at + step];
    if (!line || !next) return undefined;
    return next[Math.min(this.activeIndex - line[0]!, next.length - 1)];
  }

  /** Moves the active option (clamped), updating only the affected buttons plus the combobox's
   *  `aria-activedescendant` — no re-render. `focusTarget` distinguishes the grid's roving-focus
   *  idiom (focus follows the active option) from the search input's combobox idiom (focus stays
   *  in the input). `fromUpdate` defers a window re-render the reveal needs to the next frame, so
   *  the update that called it does not schedule another one. */
  private setActiveIndex(next: number, focusTarget: boolean, fromUpdate = false): void {
    const buttons = this.optionButtons();
    if (buttons.length === 0 && !this.isVirtualized) return;
    this.activeIndex = Math.max(0, Math.min(next, this.flatItems.length - 1));
    if (focusTarget) {
      this.pendingGridFocus = {
        item: this.flatItems[this.activeIndex],
        index: this.activeIndex,
        keepsFocus: captureFocusContinuity(this),
      };
    }
    const target = this.isVirtualized
      ? this.renderRoot.querySelector<HTMLButtonElement>(
          `[part="emoji"][data-index="${this.activeIndex}"]`,
        )
      : buttons[this.activeIndex];
    const previous = this.renderRoot.querySelector<HTMLButtonElement>('[part="emoji"][data-active]');
    if (previous && previous !== target) {
      previous.tabIndex = -1;
      previous.removeAttribute('data-active');
    }
    if (target) {
      target.tabIndex = 0;
      target.setAttribute('data-active', '');
      this.searchEl?.setAttribute('aria-activedescendant', target.id);
    } else if (this.isVirtualized) {
      this.searchEl?.setAttribute('aria-activedescendant', `${this.gridId}-item-${this.activeIndex}`);
    }
    const grid = this.renderRoot.querySelector<HTMLElement>('[part="grid"]');
    if (grid && this.isVirtualized) {
      const rowIndex = findVirtualRowIndex(this.virtualRows(), this.activeIndex);
      if (rowIndex >= 0 && (!fromUpdate || rowIndex > 0 || this.virtualScrollTop > 0)) {
        const { rowHeight } = this.geometry();
        const before = grid.scrollTop;
        revealRange(grid, rowIndex * rowHeight, rowHeight);
        // A hydrated button may mount a frame later. Revealing it again on focus would undo a newer scroll.
        if (this.ssrHydratedVirtual && this.pendingGridFocus) this.pendingGridFocus.preserveScroll = true;
        if (grid.scrollTop !== before) {
          this.virtualScrollTop = grid.scrollTop;
          if (!fromUpdate) this.syncVirtualRows();
          else if (!this.scrollFrame.pending) this.scrollFrame.schedule(() => this.syncVirtualRows());
        }
      }
    } else if (grid && target) revealRow(grid, target);
    const focusable = focusTarget
      ? (target ??
          (this.isVirtualized
            ? this.renderRoot.querySelector<HTMLButtonElement>(
                `[part="emoji"][data-index="${this.activeIndex}"]`,
              )
            : undefined))
      : undefined;
    if (focusTarget && focusable) {
      this.pendingGridFocus = undefined;
      focusable.focus();
    }
  }

  private onSearchInput = (event: Event): void => {
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement | null;
    if (isLiveDisabled(this)) {
      if (input && input.value !== this.queryText) input.value = this.queryText;
      return;
    }
    this.pendingGridFocus = undefined;
    this.queryText = (event.target as HTMLInputElement).value;
    this.activeIndex = 0;
  };

  // The native `::-webkit-search-cancel-button` reset in emoji-picker.styles.ts removes the
  // browser's own clear affordance with no replacement -- this button, and the search input's
  // refocus afterward, restore a real one-click way to reset the filter.
  private onClearSearch = (): void => {
    if (isLiveDisabled(this) || this.queryText === '') return;
    this.pendingGridFocus = undefined;
    this.queryText = '';
    this.activeIndex = 0;
    this.searchEl?.focus();
  };

  // Native focus/blur neither bubble nor cross the shadow boundary, so a host-level @focus/@blur
  // listener on <lr-emoji-picker> would never fire without this bridge -- mirrors
  // <lr-input>'s/<lr-select>'s onFocus/onBlur pair.
  private onSearchFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onSearchBlur = (event: FocusEvent): void => {
    // Interaction is recorded by the shared host `focusout` handler, which ignores a platform blur
    // from disablement and a move to another target inside this picker (search to grid).
    relayNativeEvent(this, event);
  };

  private pick(item: EmojiPickerItem): void {
    if (isLiveDisabled(this)) return;
    const detail = { value: item.emoji, previousValue: this.value };
    this.value = item.emoji;
    this.syncSelectedProjection();
    dispatchNativeInputEvent(this);
    this.emit('lr-input', detail);
    dispatchNativeEvent(this, 'change');
    this.emit('lr-change', detail);
    this.emit('lr-activate', { value: item.emoji });
  }

  // Shared between the search input (combobox idiom: focus stays in the input while
  // `aria-activedescendant` tracks the active option) and the grid itself (roving tabindex: focus
  // follows the active option).
  private onNavigationKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || shouldIgnoreNavigationKey(event)) return;
    const items = this.flatItems;
    if (items.length === 0) return;
    const inSearch = event.currentTarget === this.searchEl;
    // "Forward" follows reading direction: the wrapped flex grid mirrors under RTL, so the arrow
    // that moves visually toward the line end swaps with it.
    const forwardKey = this.effectiveDirection === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = this.effectiveDirection === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    let target: number;
    // In the input, ArrowLeft/ArrowRight keep their native caret meaning, like Home/End.
    if (event.key === forwardKey && !inSearch) target = this.activeIndex + 1;
    else if (event.key === backwardKey && !inSearch) target = this.activeIndex - 1;
    else if (event.key === 'ArrowDown') target = this.rowNeighbor(1) ?? items.length - 1;
    else if (event.key === 'ArrowUp') target = this.rowNeighbor(-1) ?? 0;
    // In the input, Home/End keep their native caret meaning.
    else if (event.key === 'Home' && !inSearch) target = 0;
    else if (event.key === 'End' && !inSearch) target = items.length - 1;
    else if (event.key === 'Enter' || (event.key === ' ' && !inSearch)) {
      // Space only picks from the grid -- in the search input it types a literal space.
      event.preventDefault();
      if (isRepeatedActivationKey(event)) return;
      const item = items[this.activeIndex];
      if (item) this.pick(item);
      return;
    } else {
      return;
    }
    event.preventDefault();
    if (inSearch) this.pendingGridFocus = undefined;
    this.setActiveIndex(target, !inSearch);
  };

  // Keeps the active option in lockstep with real focus, so Enter/Space always activates the
  // focused button -- focus can land on any option without passing through the arrow-key path
  // (Shift+Tab back into the grid, a consumer's own `focus()` call).
  private onGridFocusIn = (event: FocusEvent): void => {
    const button = event.target;
    if (
      (button as Partial<Node> | null)?.nodeType !== 1 ||
      (button as Partial<Element>).localName !== 'button'
    ) {
      return;
    }
    const option = button as HTMLButtonElement;
    const indexed = Number(option.dataset['index']);
    const index = Number.isInteger(indexed) ? indexed : this.optionButtons().indexOf(option);
    if (this.pendingGridFocus) return;
    this.focusedGridItem = this.flatItems[index];
    if (index >= 0 && index !== this.activeIndex) this.setActiveIndex(index, false);
  };

  // One delegated listener for every option; `data-index` addresses the current projection.
  private onGridClick = (event: MouseEvent): void => {
    const option = (event.target as Partial<Element> | null)?.closest?.('[part="emoji"]') as HTMLElement | null | undefined;
    const item = option ? this.flatItems[Number(option.dataset['index'])] : undefined;
    if (item) this.pick(item);
  };

  private onGridScroll = (event: Event): void => {
    if (!this.isVirtualized) return;
    const grid = event.currentTarget as HTMLElement;
    this.virtualScrollTop = grid.scrollTop;
    if (!this.scrollFrame.pending) this.scrollFrame.schedule(() => this.syncVirtualRows());
  };

  private syncGridObserver(): void {
    const grid = this.isConnected && this.isVirtualized
      ? this.renderRoot?.querySelector<HTMLElement>('[part="grid"]') ?? undefined
      : undefined;
    if (grid === this.observedGrid) return;
    this.resetGridObserver();
    this.observedGrid = grid;
    if (grid) {
      grid.addEventListener('scroll', this.onGridScroll, { passive: true });
      this.gridResizeObserver.observe(grid);
    }
  }

  private resetGridObserver(): void {
    this.observedGrid?.removeEventListener('scroll', this.onGridScroll);
    this.gridResizeObserver.clear();
    this.observedGrid = undefined;
    this.scrollFrame.cancel();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated && !isServer && this.shadowRoot?.querySelector('[part="virtual-row"]') !== null) {
      this.ssrHydratedVirtual = true;
    }
    // Declarative rows reuse buttons by position. Keep the active option focused when the
    // window shifts, even if its old button now displays a different emoji.
    if (this.ssrHydratedVirtual && !this.pendingGridFocus && this.isVirtualized &&
      shadowFocusTarget(this)?.getAttribute('data-index') === String(this.activeIndex)) {
      this.pendingGridFocus = {
        index: this.activeIndex, item: this.flatItems[this.activeIndex], keepsFocus: captureFocusContinuity(this), preserveScroll: true,
      };
    }
    if (changed.has('size')) this.geometryCache = undefined;
    // A collection that no longer reaches the active option restarts it, windowed or not; a
    // focused option is instead resolved to its nearest survivor in updated().
    if (!this.pendingGridFocus && this.activeIndex >= this.flatItems.length) this.activeIndex = 0;
    this.syncGeometryProbe();
  }

  @state() private inputLimited = false;
  private limitMounted = false;
  private ssrHydratedVirtual = false;
  protected override updated(changed: PropertyValues): void {
    this.updatingFocus = true;
    try {
      super.updated(changed);
      this.updatedFocusAware(changed);
    } finally {
      this.updatingFocus = false;
    }
  }

  private updatedFocusAware(changed: PropertyValues): void {
    if (this.limitMounted && changed.has('inputLimited') && this.inputLimited) this.announcements.announcePolite(this.localize('emojiPickerInputLimit'));
    this.limitMounted = true;
    const virtualized = this.isVirtualized;
    const enteredVirtual = virtualized && !this.wasVirtualized;
    if (!virtualized && this.wasVirtualized) {
      this.cancelVirtualBatch?.();
      this.cancelVirtualBatch = undefined;
      this.virtualPool.clear();
      this.cachedGridWidth = undefined;
      this.cachedGridHeight = undefined;
    }
    this.wasVirtualized = virtualized;
    // A changed inherited locale can change filtered results without a property write.
    const dataChanged = this.renderedItems !== this.flatItems || changed.has('queryText') || changed.has('groups');
    this.renderedItems = this.flatItems;
    // Catches a locale change after the first mount -- effectiveLocale can change through the
    // `locale` property (in `changed`) or an inherited document/ancestor subscription (not), so
    // this runs unconditionally every cycle; loadBuiltInGroups() itself is a cheap no-op once the
    // built-in dataset already reflects the current locale.
    this.loadBuiltInGroups();
    if (virtualized && !this.ssrHydratedVirtual) {
      const onlySkippable =
        !enteredVirtual && !dataChanged &&
        changed.size > 0 &&
        [...changed.keys()].every((key) => VIRTUAL_ROW_SYNC_SKIP_PROPS.has(key));
      const onlyDisabled =
        !enteredVirtual && !dataChanged &&
        changed.size === 1 &&
        changed.has('disabled');
      const onlyValue =
        !enteredVirtual && !dataChanged &&
        changed.size === 1 &&
        changed.has('value');
      if (onlyDisabled) {
        this.virtualPool.syncDisabled(this.effectiveDisabled);
      } else if (onlyValue) {
        this.syncSelectedProjection();
      } else if (!onlySkippable) {
        // When the permanent probe is already mounted (the steady-state and built-in async load
        // path), batch reads before writes across all sibling pickers in the same microtask turn so
        // 50 concurrent mounts share one layout/style pass and still settle before `updateComplete`.
        if (this.geometryProbe && this.liveGeometryReady && this.isConnected) {
          this.pendingVirtualSampleScroll ||= enteredVirtual || dataChanged;
          this.pendingVirtualPostSync ||= dataChanged;
          this.scheduleVirtualBatch();
          this.syncGridObserver();
          return;
        }
        this.syncVirtualRows(enteredVirtual || dataChanged);
      }
    }
    this.bindRenderedGeometryProbe();
    this.syncGridObserver();
    this.finishDataChangedFocus(dataChanged, virtualized);
  }

  private readonly virtualBatchEntry: EmojiVirtualBatchEntry = {
    read: () => {
      if (!this.isConnected || !this.isVirtualized) return;
      this.geometry();
      const grid = this.renderRoot?.querySelector<HTMLElement>('[part="grid"]');
      if (grid) {
        if (this.cachedGridWidth === undefined && grid.clientWidth > 0) {
          this.cachedGridWidth = grid.clientWidth;
        }
        if (this.cachedGridHeight === undefined && grid.clientHeight > 0) {
          this.cachedGridHeight = grid.clientHeight;
        }
        if (this.pendingVirtualSampleScroll) {
          this.virtualScrollTop = grid.scrollTop;
        }
      }
    },
    write: () => {
      this.cancelVirtualBatch = undefined;
      const postSync = this.pendingVirtualPostSync;
      this.pendingVirtualSampleScroll = false;
      this.pendingVirtualPostSync = false;
      if (!this.isConnected || !this.isVirtualized) return;
      this.updatingFocus = true;
      try {
        this.syncVirtualRows(false, true);
        this.bindRenderedGeometryProbe();
        this.finishDataChangedFocus(postSync, true);
      } finally {
        this.updatingFocus = false;
      }
    },
  };

  private scheduleVirtualBatch(): void {
    this.cancelVirtualBatch?.();
    this.cancelVirtualBatch = scheduleEmojiVirtualBatch(this, this.virtualBatchEntry);
  }

  private finishDataChangedFocus(dataChanged: boolean, virtualized: boolean): void {
    if (!dataChanged) {
      this.restorePendingGridFocus();
      return;
    }
    if (this.flatItems.length === 0) {
      // No options: the combobox must not reference a nonexistent descendant.
      this.searchEl?.removeAttribute('aria-activedescendant');
      if (this.pendingGridFocus) {
        const { keepsFocus } = this.pendingGridFocus;
        this.pendingGridFocus = undefined;
        if (keepsFocus()) this.searchEl?.focus();
      }
      return;
    }
    if (this.pendingGridFocus) {
      const retainedIndex = this.pendingGridFocus.item
        ? this.flatItems.indexOf(this.pendingGridFocus.item)
        : -1;
      this.activeIndex = retainedIndex >= 0
        ? retainedIndex
        : Math.max(0, Math.min(this.pendingGridFocus.index, this.flatItems.length - 1));
      this.pendingGridFocus.item = this.flatItems[this.activeIndex];
      this.pendingGridFocus.index = this.activeIndex;
      if (virtualized) this.syncVirtualRows();
    }
    // The grid just re-rendered: re-assert roving focus separately from committed selection.
    this.setActiveIndex(this.activeIndex, false, true);
    this.syncSelectedProjection();
    this.restorePendingGridFocus();
  }

  private syncVirtualRows(sampleScrollTop = false, skipGridRead = false): void {
    if (this.ssrHydratedVirtual) {
      // Lit owns these rows. Defer focus repair from updated() to avoid a change during update.
      if (!this.updatingFocus) this.requestUpdate();
      else if (!this.scrollFrame.pending) this.scrollFrame.schedule(() => this.requestUpdate());
      return;
    }
    const spacer = this.renderRoot?.querySelector<HTMLElement>('[part="virtual-spacer"]');
    if (!spacer || !this.isVirtualized) return;
    const rows = this.virtualRows();
    const { rowHeight } = this.geometry();
    let viewportHeight = this.cachedGridHeight;
    if (!skipGridRead && (sampleScrollTop || (viewportHeight === undefined && this.liveGeometryReady))) {
      const grid = this.renderRoot?.querySelector<HTMLElement>('[part="grid"]');
      if (grid && this.liveGeometryReady) {
        // Ensure spacer height is in place before sampling clientHeight when returning from a
        // non-virtualized render (grid uses max-block-size, so an empty spacer collapses it to 0).
        spacer.style.setProperty('block-size', `${rows.length * rowHeight}px`);
        if (viewportHeight === undefined) {
          if (grid.clientWidth > 0) this.cachedGridWidth = grid.clientWidth;
          if (grid.clientHeight > 0) {
            this.cachedGridHeight = grid.clientHeight;
            viewportHeight = grid.clientHeight;
          }
        }
        if (sampleScrollTop) {
          this.virtualScrollTop = grid.scrollTop;
        }
      }
    }
    this.virtualScrollTop = this.virtualPool.sync(spacer, {
      rows,
      rowHeight,
      scrollTop: this.virtualScrollTop,
      viewportHeight: viewportHeight || 256,
      total: this.flatItems.length,
      activeIndex: this.activeIndex,
      selectedIndex: this.selectedIndex,
      disabled: this.effectiveDisabled,
      gridId: this.gridId,
      groupLabel: (group) => this.groupLabel(group),
    });
  }

  private restorePendingGridFocus(): void {
    if (!this.pendingGridFocus) return;
    const target = this.renderRoot.querySelector<HTMLButtonElement>(
      `[part="emoji"][data-index="${this.activeIndex}"]`,
    );
    if (!target) return;
    const { keepsFocus, preserveScroll } = this.pendingGridFocus;
    this.pendingGridFocus = undefined;
    if (keepsFocus()) target.focus({ preventScroll: preserveScroll === true });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resetOwnerRealmResources();
  }

  /** The localized peer-load failure message: not installed, or installed but not loaded. */
  private peerLoadMessage(): string {
    return this.localize(this.peerLoadFailure === 'missing' ? 'emojiPickerPeerMissing' : 'emojiPickerLoadError');
  }

  /** Announces the peer-load failure once, through the owning document's shared assertive sink. */
  private announcePeerLoadFailure(): void {
    if (!this.isConnected) return;
    this.announcements.announceAssertive(this.peerLoadMessage());
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.virtualPool.clear();
    this.cachedGridWidth = undefined;
    this.cachedGridHeight = undefined;
    this.wasVirtualized = false;
    this.resetOwnerRealmResources();
    this.hostDescription.adopted();
  }

  private resetOwnerRealmResources(): void {
    this.cancelVirtualBatch?.();
    this.cancelVirtualBatch = undefined;
    this.pendingVirtualSampleScroll = false;
    this.pendingVirtualPostSync = false;
    this.geometryFrame.cancel();
    if (this.pendingGroupsLoad) {
      this.pendingGroupsLoad = undefined;
      this.builtInGroupsLocale = undefined;
    }
    this.pendingGridFocus = undefined;
    this.resetGridObserver();
    // The probe node itself stays in the shadow root (it is re-observed on reconnect); only the
    // observer is torn down, so nothing keeps measuring while detached.
    this.resetGeometryObserver();
  }

  private renderEmojiButton(
    item: EmojiPickerItem,
    itemIndex: number,
    total: number,
    selectedIndex: number,
  ): TemplateResult {
    return html`<button
      type="button"
      part="emoji"
      id=${`${this.gridId}-item-${itemIndex}`}
      data-index=${itemIndex}
      role="option"
      tabindex=${live(itemIndex === this.activeIndex ? '0' : '-1')}
      aria-selected=${live(itemIndex === selectedIndex ? 'true' : 'false')}
      aria-setsize=${total}
      aria-posinset=${itemIndex + 1}
      aria-label=${normalizeLabel(item.name) ?? nothing}
      ?data-active=${live(itemIndex === this.activeIndex)}
      ?disabled=${this.effectiveDisabled}
    >${item.emoji}</button>`;
  }

  private renderVirtualSpacer(): TemplateResult {
    if (isServer || this.ssrHydratedVirtual) {
      const rows = this.virtualRows();
      const { rowHeight } = this.geometry();
      const total = this.flatItems.length;
      const selectedIndex = this.selectedIndex;
      const startRow = isServer || !this.hasUpdated ? 0 : Math.max(0, Math.floor(this.virtualScrollTop / rowHeight) - 2);
      const count = isServer || !this.hasUpdated ? 16 : Math.ceil((this.cachedGridHeight || 256) / rowHeight) + 5;
      const visible = virtualRowIndices(rows, startRow, Math.min(rows.length, startRow + count), this.activeIndex);
      return html`<div part="virtual-spacer" style=${styleMap({ blockSize: `${rows.length * rowHeight}px` })}>${visible.map(
        (rowIndex) => {
          const row = rows[rowIndex]!;
          return html`<div part="virtual-row" role="group" style=${styleMap({ transform: `translateY(${rowIndex * rowHeight}px)` })}><div part=${row.group ? 'group-label' : 'virtual-label'} aria-hidden=${row.group ? nothing : 'true'}>${row.group ? this.groupLabel(row.group) : nothing}</div><div part="virtual-items">${row.items.map(
            (item, offset) => this.renderEmojiButton(item, row.startIndex + offset, total, selectedIndex),
          )}</div></div>`;
        },
      )}</div>`;
    }
    return html`<div part="virtual-spacer"></div>`;
  }

  override render(): TemplateResult {
    const items = this.flatItems;
    const selectedIndex = this.selectedIndex;
    let index = -1;
    const hasLabel = this.slotPresence.has('label') || normalizeLabel(this.label) !== undefined;
    const { hasHint, hasError, hasResolvedError, describedBy } = formControlSupportingState({
      presence: this.slotPresence,
      idPrefix: 'emoji-picker',
      hint: this.hint,
      errorText: this.errorText,
      helpTextSlot: false,
    });
    const invalid = hasResolvedError || (this.touched && !this.internals.validity.valid && !isBarredFromValidation(this, this.internals));
    const gridLabel = hostAriaLabel(this);
    const searchLabel = this.localize('emojiPickerSearchLabel');
    const placeholder = this.searchPlaceholder ?? this.localize('emojiPickerSearchPlaceholder');
    const searchPlaceholder = placeholder.trim() ? placeholder : searchLabel;
    return html`<div part="form-control"><div part="form-control-label" id=${this.labelId} ?hidden=${!hasLabel}>${this.label}<slot name="label"></slot></div><div part="base">${this.inputLimited ? html`<p part="limit">${this.localize('emojiPickerInputLimit')}</p>` : nothing}<div part="search-wrapper"><input
              part="search"
              dir=${this.queryText ? 'auto' : nothing}
              type="search"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              spellcheck="false"
              autocorrect="off"
              .value=${live(this.queryText)}
              aria-label=${searchLabel}
              placeholder=${searchPlaceholder}
              aria-controls=${this.gridId}
              ?disabled=${this.effectiveDisabled}
              @input=${this.onSearchInput}
              @keydown=${this.onNavigationKeyDown}
              @focus=${this.onSearchFocus}
              @blur=${this.onSearchBlur}
            />${this.queryText !== ''
              ? html`<button
                  part="search-clear"
                  type="button"
                  ?disabled=${this.effectiveDisabled}
                  aria-label=${this.localize('clear')}
                  @click=${this.onClearSearch}
                ><span aria-hidden="true" inert>${closeIcon()}</span></button>`
              : nothing}</div><div
            part="grid"
            id=${this.gridId}
            role="listbox"
            aria-label=${gridLabel ?? (hasLabel ? nothing : this.localize('emojiPickerGridLabel'))}
            aria-labelledby=${gridLabel === null && hasLabel ? this.labelId : nothing}
            aria-describedby=${describedBy ?? nothing}
            aria-required=${this.required ? 'true' : 'false'}
            aria-invalid=${invalid ? 'true' : 'false'}
            @keydown=${this.onNavigationKeyDown}
            @focusin=${this.onGridFocusIn}
            @click=${this.onGridClick}
          >${items.length === 0
              ? this.peerLoadFailure
                ? html`<div
                    part="load-error"
                    role="option"
                    aria-selected="false"
                    aria-disabled="true"
                  >${this.peerLoadMessage()}</div>`
                : html`<div
                    part="empty"
                    role="option"
                    aria-selected="false"
                    aria-disabled="true"
                  >${this.localize('emojiPickerEmpty')}</div>`
              : this.isVirtualized
                ? this.renderVirtualSpacer()
                : this.filteredGroups.map(
                  (group, groupIndex) => html`<div role="group" class="group" aria-labelledby=${`${this.gridId}-group-${groupIndex}`}><div part="group-label" id=${`${this.gridId}-group-${groupIndex}`}>${this.groupLabel(group)}</div>${group.emojis.map((item) => {
                        index++;
                        return this.renderEmojiButton(item, index, items.length, selectedIndex);
                      })}</div>`,
                )}<div data-probe="root" aria-hidden="true"><div data-probe="item"></div><div data-probe="gap"></div><div data-probe="row"></div></div></div>${this.peerLoadFailure === 'failed' && items.length === 0
            ? html`<button part="load-retry" type="button" ?disabled=${this.effectiveDisabled} @click=${this.retryLoad}>${this.localize('retry')}</button>`
            : nothing}</div>${renderFormControlHintError({ idPrefix: 'emoji-picker', hint: this.hint, errorText: this.errorText, hasHint, hasError })}</div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-emoji-picker': LyraEmojiPicker;
  }
}
