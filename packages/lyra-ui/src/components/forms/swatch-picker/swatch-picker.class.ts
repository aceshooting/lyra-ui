import { isRuntimeArray } from '../../../internal/object-guards.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { resolveListMove } from '../../../internal/list-navigation.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from '../../../internal/style-map.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import type { GemstoneKey } from '../../../theme/gemstones.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { getSwatchGemstoneAssets, loadSwatchGemstoneAssets } from './swatch-gemstone-assets.js';
import { requiredSizeConverter, type LyraSize } from '../../../internal/variants.js';
import { styles } from './swatch-picker.styles.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { literalSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { captureFocusContinuity, mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { deferClick } from '../../../internal/deferred-click.js';

export interface SwatchPickerItem {
  /** The option's value -- reported in `lr-change` and matched against `value`. */
  readonly value: string;
  /** The swatch's fill color. Invalid CSS colors and `url()` paint servers are ignored. */
  readonly color: string;
  /** The swatch's nonblank accessible name; also used as its native `title` tooltip. Rows with
   * an empty or whitespace-only label are omitted. */
  readonly label: string;
  /** Optional decorative custom shape rendered in place of the plain filled circle -- e.g. a gem
   *  or other brand-specific glyph. Its rendered subtree is inert and aria-hidden. A
   *  `currentColor`-based SVG (fill or stroke) picks up `color` automatically via the swatch's
   *  `color` CSS property, matching `<lr-segmented>`'s `LyraSegmentedItem.icon` field. */
  readonly icon?: unknown;
  /** Canonical gemstone to render automatically in `mode="gemstone"`. An explicit `icon` still
   * wins, so a consumer can customize one option without leaving gemstone mode. */
  readonly gemstone?: GemstoneKey | undefined;
  /** Marks this swatch unavailable: a genuinely `disabled` button that arrow keys skip, dimmed like
   *  a disabled picker. The rest of the row stays selectable. */
  readonly disabled?: boolean | undefined;
}

export type LyraSwatchPickerMode = 'swatch' | 'gemstone';

const SWATCH_PICKER_MODE = literalSetConverter<LyraSwatchPickerMode>(
  ['swatch', 'gemstone'],
  'swatch'
);

/** Detail of `lr-change-request`. */
export interface LyraSwatchPickerChangeRequestDetail {
  /** The value the activated swatch proposes. */
  readonly value: string;
  /** The value the picker holds while the request dispatches. */
  readonly previousValue: string | null;
}

export interface LyraSwatchPickerEventMap {
  'lr-change-request': CustomEvent<LyraSwatchPickerChangeRequestDetail>;
  'lr-change': CustomEvent<{ value: string; previousValue?: string | null }>;
  'lr-activate': CustomEvent<{ value: string }>;
}

/**
 * `<lr-swatch-picker>` -- a single-select picker over a small, fixed set of color swatches with
 * the WAI-ARIA APG `radiogroup` contract built in: `role="radiogroup"`/`role="radio"`, roving
 * tabindex, automatic activation (click or arrow-key move both select immediately, like a native
 * radio group), cyclic Arrow/Home/End navigation (Up/Down as well as Left/Right, so a wrapped grid
 * moves with either pair). Distinct from `<lr-color-picker>`'s freeform
 * native color input -- this picks exactly one of N designer-chosen named colors, the shape apps
 * otherwise hand-roll as a row of round accent-color buttons.
 *
 * `mode="gemstone"` uses the shared faceted gemstone glyph for items carrying a `gemstone`
 * key and opts into the gemstone glow/shine defaults. The checked swatch's automatic glyph is
 * themed by the exact same `gemstoneSelectedGlyphStyles` stylesheet exported from
 * `theme/gemstones.js`, loaded for automatic gemstone glyphs and applied through the same
 * `data-lr-gemstone-selected` attribute documented on that export -- so a glyph rendered anywhere
 * else on the page (for example a header trigger showing the current selection) can reach the
 * identical halo/shine by consuming that export directly, and the two can never drift apart. An
 * inherited `--lr-gemstone-selected-animation: none` stops the automatic glyph's shine while
 * preserving its static halo and selection; removing the override restores the default loop.
 * Application and OS reduced motion take precedence over an explicit animation. An
 * explicit `icon` override on a `mode="gemstone"` item is a consumer-authored shape, not that
 * shared glyph, so it keeps this picker's own generic selected-icon shine instead (see
 * `--lr-swatch-picker-gemstone-selected-blur`/`-shine-duration` below). The `items` array controls
 * display order and `value` still controls the initial selection. Live option reorders preserve
 * focus by option identity; removing the focused option moves focus to the nearest surviving
 * swatch without changing the controlled `value` or emitting `lr-change`.
 * Equivalent fresh items retain their immutable snapshots and radio nodes without blurring
 * keyboard focus. Duplicate values remain distinct occurrences; custom icons match by identity.
 *
 * `disabled` locks the whole picker: every swatch renders as a real `disabled` `<button>` (out of
 * the tab sequence, inert to activation), keyboard navigation and `click()` become no-ops, and the
 * swatches dim with a `not-allowed` cursor. It is the picker's own attribute only — this control is
 * deliberately not form-associated (it submits nothing, carries no `name`, validity or reset
 * semantics), so an ancestor `<fieldset disabled>` does not cascade into it.
 *
 * Own `disabled` takes effect immediately for host activation and focus, including calls made in
 * the same task as the property change. Blocked activation leaves value and change events untouched;
 * blocked focus keeps outside focus in place.
 *
 * @customElement lr-swatch-picker
 * @event lr-change-request - A user activation (click or an Arrow/Home/End key) is
 *   about to select a swatch other than the current selection; `detail: { value, previousValue }`
 *   carries the proposed value while `value` still holds the current one. Cancelable: calling
 *   `preventDefault()` keeps the current selection and `lr-change` does not fire. A listener may
 *   instead resolve the request by assigning `value` itself, which also suppresses the built-in
 *   commit. A refused or redirected request emits no `lr-activate` and, from the keyboard, leaves
 *   focus on the swatch it started from.
 * @event lr-change - Fired when the selected value changes via click or keyboard.
 *   `detail: { value, previousValue }`.
 * @event lr-activate - Fired on every activation of a swatch -- a click, or an Arrow/Home/End key
 *   that lands on one -- whether or not the selection actually moved, unless a select request
 *   refused or redirected it. `detail: { value }` carries
 *   the activated swatch's own value. Bubbling and composed, so a host outside the shadow tree
 *   receives it. Not cancelable: it is a notification that the user picked a swatch, not a veto
 *   point, and nothing in this component branches on it. Re-picking the current value is the case
 *   `lr-change` deliberately stays silent for, and it is otherwise unobservable -- the swatches
 *   live in this shadow root, so a retargeted `click` names no swatch, and keyboard activation
 *   (Home on an already-first selection, End on an already-last one, an arrow key in a one-item
 *   row) produces no click at all. When an activation does move the selection, `lr-change` is
 *   emitted first, so a listener reading `value` from either event sees the settled selection.
 * @cssstate selected - The live value matches an option in the current palette.
 * @csspart base - The `role="radiogroup"` root.
 * @csspart swatch - A single `role="radio"` color swatch's interactive hit target; sized via
 *   `--lr-swatch-picker-hit-size` (its private default follows `size` and is floored at 24px),
 *   independent of the smaller visible fill/icon rendered inside it. A public value wins.
 * @csspart swatch-selected - Token added to the selected swatch, so it can be styled from outside
 *   with `::part(swatch-selected)`.
 * @csspart swatch-fill - The compact filled circle rendered when the option has no custom `icon`.
 * @csspart swatch-icon - Optional decorative custom shape supplied by the option's `icon` field;
 *   its subtree is inert and hidden from assistive technology. When present it replaces
 *   `swatch-fill` and the swatch renders unfilled/unbordered behind it.
 * @cssprop [--lr-swatch-picker-selected-color=var(--lr-color-brand)] - Ring color drawn around
 *   the selected swatch, themeable independently of the focus ring and every other ring color.
 * @cssprop [--lr-swatch-picker-selected-blur=0] - Blur radius of that same ring. 0 by default
 *   (a crisp ring); set a real length (e.g. 0.4rem) for a soft glow instead.
 * @cssprop [--lr-swatch-picker-shine-duration=0s] - Duration of a rhythmic brighten-and-settle
 *   "shine" on the selected swatch. `0s` (the default) is a no-op -- a static look. Set a real duration (e.g. 1.6s) for a pulsing shine; disabled outright under
 *   `prefers-reduced-motion: reduce`. Independent of `--lr-swatch-picker-selected-blur` (a separate
 *   `filter: brightness()` animation, not `box-shadow`), so the two compose freely, and works
 *   identically for a plain color circle and an icon swatch alike.
 * @cssprop [--lr-swatch-picker-gemstone-selected-blur=var(--lr-gemstone-selected-blur, var(--lr-size-0-5rem))] - Selected glow
 *   blur used by `mode="gemstone"` when `--lr-swatch-picker-selected-blur` is not overridden.
 *   Applies to a plain color-fill swatch and to a consumer-supplied `icon` override; the
 *   automatic gemstone glyph itself is themed by `--lr-gemstone-selected-blur` directly (see
 *   `theme/gemstones.js`'s `gemstoneSelectedGlyphStyles`), which this hook's own default now
 *   aliases so the two cannot silently drift apart.
 * @cssprop [--lr-swatch-picker-gemstone-shine-duration=var(--lr-gemstone-selected-shine-duration, var(--lr-transition-ambient))] - Selected shine timing used by
 *   `mode="gemstone"` when `--lr-swatch-picker-shine-duration` is not overridden. Same scope and
 *   aliasing as `--lr-swatch-picker-gemstone-selected-blur` above.
 * @cssprop --lr-gemstone-selected-animation - Animation shorthand for the checked automatic
 *   gemstone glyph; unset uses the shared shine loop. Set `none` to retain a static halo.
 * @cssprop [--lr-swatch-picker-hit-size=var(--lr-size-2-5rem)] - Hit-area size (both
 *   min-inline-size and min-block-size) for the swatch button. Its private default follows the
 *   active tier and is floored at 24px; an inherited or direct public value wins.
 * @cssprop [--lr-swatch-picker-fill-size=var(--lr-theme-swatch-picker-fill-size, var(--lr-size-1-5rem))] - Visible
 *   fill/icon diameter for the swatch. Its private default follows the active tier. Set
 *   `--lr-theme-swatch-picker-fill-size` on an ancestor to give every tier a shared default, or set
 *   this component hook on an ancestor/direct host to override every tier.
 * @cssprop [--lr-swatch-picker-gap=var(--lr-space-xs)] - Gap between swatches.
 * @cssprop [--lr-swatch-picker-wrap=wrap] - `flex-wrap` on the swatch row. Wraps by default; set `nowrap` to confine every swatch to a single row (e.g.
 *   inside a fixed-width popover panel whose height must not shift from a second row).
 * @cssprop [--lr-swatch-picker-swatch-scroll-margin-inline=0] - Inline scroll margin on each `[part~='swatch']` button.
 * @cssprop [--lr-swatch-picker-swatch-filter=none] - Resting CSS `filter` applied to `[part~='swatch']`.
 * @cssprop [--lr-swatch-picker-swatch-hover-transform=none] - Hover `transform` applied to enabled `[part~='swatch']` buttons; disabled under `prefers-reduced-motion: reduce` and reduced-motion scopes.
 * @status stable
 * @since 4.0.0
 */
export class LyraSwatchPicker extends LyraElement<LyraSwatchPickerEventMap> {
  static override styles = [LyraElement.styles, styles];
  static override properties = {
    items: { attribute: false, noAccessor: true },
  };

  private readonly stateInternals = attachInternalsSafely(this);
  private _items: readonly SwatchPickerItem[] = Object.freeze([]);
  // A button's data-index names an occurrence in the last render, even during a live reorder.
  private renderedItems = this._items;
  private itemsSource?: unknown;
  /** Bumped per assignment so a nested assignment made by an item getter wins over the outer one. */
  private itemsGeneration = 0;
  private readonly itemSnapshots = new WeakMap<object, SwatchPickerItem>();
  /** The selectable color swatches, in display order. Assign a new array to update: mutating an
   *  array and assigning it again does not. Each assignment re-reads every item's fields, so an item
   *  object mutated in place updates when passed again inside a new array. */
  get items(): readonly SwatchPickerItem[] {
    return this._items;
  }
  set items(next: readonly SwatchPickerItem[]) {
    const old = this._items;
    // Rebinding the same array (or this getter's snapshot) is a no-op: assign a new array to update.
    if (next === this.itemsSource || next === old) return;
    this.itemsSource = next;
    const generation = ++this.itemsGeneration;
    const snapshots: SwatchPickerItem[] = [];
    const rows: SwatchPickerItem[] = [];
    // Reserve surviving raw identities before fresh equivalents can consume their snapshots.
    const reserved = new Set<SwatchPickerItem | undefined>();
    let length = 0;
    if (isRuntimeArray(next)) {
      try {
        length = Math.min(next.length, 512);
      } catch {
        // A hostile length getter leaves no readable rows.
      }
    }
    for (let index = 0; index < length; index++) {
      // A getter that assigned `items` again superseded this assignment; its result stands.
      if (generation !== this.itemsGeneration) return;
      try {
        // A sparse hole is not a row, whatever the array inherits at that index.
        if (!Object.hasOwn(next, index)) continue;
        const raw = next[index];
        if (raw === null || typeof raw !== 'object') continue;
        rows.push(raw);
        reserved.add(this.itemSnapshots.get(raw));
      } catch {
        // A hostile index getter invalidates only that row.
      }
    }
    const identities = new Map<unknown, number>();
    const identity = (value: unknown): number => {
      if (!identities.has(value)) identities.set(value, identities.size);
      return identities.get(value)!;
    };
    const snapshotKey = (item: SwatchPickerItem): string => JSON.stringify([
      item.value,
      item.color,
      item.label,
      identity(item.gemstone),
      identity(item.icon),
      item.disabled === true,
    ]);
    const buckets = new Map<string, SwatchPickerItem[]>();
    // Reverse candidates so pop() consumes equivalent duplicate occurrences in their old order.
    for (const item of [...old].reverse()) {
      if (reserved.has(item)) continue;
      const key = snapshotKey(item);
      let queue = buckets.get(key);
      if (!queue) buckets.set(key, queue = []);
      queue.push(item);
    }
    for (const raw of rows) {
      // Also reached after a row was skipped or threw, so no later row is read.
      if (generation !== this.itemsGeneration) return;
      try {
        // Fields are re-read on every assignment: a caller may mutate an item object in place and
        // pass it again inside a new array, so a remembered snapshot is reused only while it still
        // describes the object.
        const { value, color, label } = raw;
        if (
          typeof value !== 'string' ||
          typeof color !== 'string' ||
          typeof label !== 'string' ||
          label.trim() === ''
        ) continue;
        const { icon, gemstone, disabled } = raw;
        const item: SwatchPickerItem = {
          value,
          color,
          label,
          ...(icon === undefined ? {} : { icon }),
          ...(gemstone === undefined ? {} : { gemstone }),
          ...(disabled === true ? { disabled } : {}),
        };
        // Checked before the snapshot of a shared object can replace the newer assignment's.
        if (generation !== this.itemsGeneration) return;
        const key = snapshotKey(item);
        const remembered = this.itemSnapshots.get(raw);
        const current = remembered !== undefined && snapshotKey(remembered) === key;
        if (current && reserved.delete(remembered)) {
          snapshots.push(remembered);
          continue;
        }
        const snapshot = buckets.get(key)?.pop() ?? Object.freeze({ ...item });
        // A repeated occurrence of the same object keeps the first occurrence's snapshot mapping.
        if (!current) this.itemSnapshots.set(raw, snapshot);
        snapshots.push(snapshot);
      } catch {
        // A hostile getter invalidates only that row; later valid swatches remain available.
      }
    }
    if (generation !== this.itemsGeneration) return;
    this._items = Object.freeze(snapshots);
    this.requestUpdate('items', old);
  }
  // A listener that answers `lr-change-request` by writing `value` finishes before
  // the built-in commit runs; the guard records that it wrote at all.
  private readonly selectGuard = new VetoWriteGuard();
  private _value: string | null = null;
  /** The currently selected option's `value`, or `null` when nothing is selected. */
  @property()
  get value(): string | null {
    return this._value;
  }
  set value(next: string | null) {
    // Unconditional, including the value already held: the guard records that a write happened.
    markVetoGuardWrite(this.selectGuard);
    const old = this._value;
    this._value = next;
    this.requestUpdate('value', old);
  }

  /** Visual size — scales the swatch hit-area and fill diameter proportionally, hit-area
   *  floored at 24px (WCAG 2.5.8); not pixel-matched to `lr-input`'s row-height scale. The Web Awesome / Shoelace spellings
   *  `small`/`medium`/`large` are accepted for `s`/`m`/`l`, so a migration is a tag rename with no
   *  attribute rewrite.
   * @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Visual treatment. `swatch` preserves the plain-circle default; `gemstone` renders the shared
   * gemstone glyph for items with a `gemstone` key and enables its glow/shine recipe. */
  @property({ reflect: true, converter: SWATCH_PICKER_MODE })
  mode: LyraSwatchPickerMode = 'swatch';

  /** Accessible-name fallback for the radiogroup when the host has no `aria-label`, used when no
   *  visible label context exists around it (e.g. no wrapping `<label>` or adjacent heading).
   *  The resolved name is set on the `role="radiogroup"` element. */
  @property({ attribute: 'aria-label', converter: declaredDefaultConverter('') }) accessibleLabel = '';

  /** Locks the whole picker: every rendered swatch becomes a genuinely `disabled` `<button>` (so
   *  it leaves the tab sequence and stops emitting activation), arrow/Home/End navigation and
   *  `click()` become no-ops, and the swatches dim to `--lr-opacity-disabled` with a `not-allowed`
   *  cursor. Use it for the usual "locked while saving" case.
   *
   *  This is the picker's OWN attribute only. `<lr-swatch-picker>` is deliberately not a
   *  form-associated element — it emits `lr-change` and is driven by `value`, but it submits
   *  nothing and has no name, validity or reset semantics — so, exactly like a native `<div>`,
   *  it takes no disablement from an ancestor `<fieldset disabled>`. Disable the picker itself
   *  alongside the fieldset when a form needs both. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  // Values are submitted/emitted as strings but are not required to be
  // unique. Retain occurrence identity separately so duplicate values do
  // not create multiple checked/tabbable radios or collapse repeat keys.
  private selectedOption?: SwatchPickerItem;
  private fallbackTabbableIndex = 0;
  private pendingActions?: (() => void)[];
  private pendingFocus?: { index: number; origin: HTMLElement };
  private focusRevealFrame?: number;
  private focusRevealView?: Window | null;
  private gemstoneStyleDocument?: Document;

  private resolveSelectedIndex(): number {
    if (this.value === null) {
      this.selectedOption = undefined;
      return -1;
    }
    const identityIndex = this.selectedOption?.value === this.value
      ? this.items.indexOf(this.selectedOption)
      : -1;
    const selectedIndex = identityIndex >= 0
      ? identityIndex
      : this.items.findIndex((option) => option.value === this.value);
    this.selectedOption = this.items[selectedIndex];
    return selectedIndex;
  }

  /** Returns false when a `lr-change-request` listener refused or redirected it. */
  private select(option: SwatchPickerItem, index: number): boolean {
    if (this.disabled || option.disabled) return false;
    const previousIndex = this.resolveSelectedIndex();
    if (index !== previousIndex || option.value !== this.value) {
      const previousValue = this.value;
      let committed = false;
      const request = requestThenCommit({
        requestDetail: { value: option.value, previousValue },
        emitRequest: (request, init: { cancelable: true }) =>
          this.emit('lr-change-request', request, init),
        guard: this.selectGuard,
        commit: () => {
          if (this.disabled || option.disabled || !this.items.includes(option)) return;
          committed = true;
          this.selectedOption = option;
          this.value = option.value;
          if (previousValue === option.value) this.requestUpdate();
          this.emit('lr-change', { value: option.value, previousValue });
        },
      });
      if (request.defaultPrevented || this.value !== option.value) return false;
      // Between duplicate values only the commit itself moves the selection.
      if (previousValue === option.value && !committed) return false;
      // A listener may have disabled the picker or replaced the palette while it decided.
      if (this.disabled || !this.items.includes(option)) return false;
    }
    // Every activation of an enabled swatch reports, including the re-pick of the current value
    // that `lr-change` is defined to stay silent for. See the class doc's `lr-activate` entry.
    this.emit('lr-activate', { value: option.value });
    return true;
  }

  private liveIndex(button: HTMLElement): number {
    const index = Number(button.dataset['index']);
    const option = this.renderedItems[index];
    if (!option) return -1;
    return this.items[index] === option ? index : this.items.indexOf(option);
  }

  private renderedIndex(index: number): number {
    const option = this.items[index];
    if (!option) return -1;
    return this.renderedItems[index] === option ? index : this.renderedItems.indexOf(option);
  }

  private focusSwatch(index: number): void {
    if (this.disabled) return;
    const button = this.renderRoot.querySelector(
      `[part~="swatch"][data-index="${this.renderedIndex(index)}"]`
    ) as HTMLElement | null;
    this.cancelFocusReveal();
    const view = this.ownerDocument.defaultView;
    this.focusRevealView = view;
    this.focusRevealFrame = view?.requestAnimationFrame(() => {
      this.focusRevealFrame = undefined;
      this.focusRevealView = undefined;
      if (!this.isConnected || this.disabled || this.ownerDocument.defaultView !== view) return;
      const focused = shadowFocusTarget(this);
      if (!isElementNode(focused) || !focused.part.contains('swatch')) return;
      // Native focus can leave a partially visible radio clipped when its center already fits.
      // Resolve the current node after consumer updates and focus restoration have settled.
      focused.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    });
    button?.focus({ preventScroll: true });
  }

  private cancelFocusReveal(): void {
    if (this.focusRevealFrame !== undefined) this.focusRevealView?.cancelAnimationFrame(this.focusRevealFrame);
    this.focusRevealFrame = undefined;
    this.focusRevealView = undefined;
  }

  override disconnectedCallback(): void {
    this.cancelFocusReveal();
    this.pendingFocus = undefined;
    this.pendingActions = undefined;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.cancelFocusReveal();
    this.pendingFocus = undefined;
    this.gemstoneStyleDocument = undefined;
    // The new document drops the selected gemstone glyph sheet built for the former one; the next
    // update adopts a sheet for this document.
    if (this.hasUpdated) this.requestUpdate();
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    setCustomState(this.stateInternals, 'selected', this.resolveSelectedIndex() >= 0);
    if (!changed.has('items')) return;
    this.pendingFocus = undefined;
    const active = shadowFocusTarget(this) as HTMLElement | null;
    if (!active?.part?.contains('swatch')) return;
    const previousOptions = changed.get('items') as
      | readonly SwatchPickerItem[]
      | undefined;
    const previousIndex = Number(active.dataset['index']);
    if (!Number.isInteger(previousIndex) || previousIndex < 0) return;
    const focusedOption = previousOptions?.[previousIndex];
    const identityIndex =
      focusedOption === undefined ? -1 : this.items.indexOf(focusedOption);
    const nextIndex =
      identityIndex >= 0
        ? identityIndex
        : Math.min(previousIndex, this.items.length - 1);
    if (nextIndex < 0) {
      this.fallbackTabbableIndex = 0;
      return;
    }
    this.pendingFocus = { index: nextIndex, origin: active };
    this.fallbackTabbableIndex = nextIndex;
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (this.gemstoneStyleDocument !== this.ownerDocument && this.usesAutomaticGemstones()) {
      const assets = getSwatchGemstoneAssets();
      if (assets && adoptStyles(this.renderRoot as ShadowRoot, assets.gemstoneSelectedGlyphStyles.cssText)) {
        this.gemstoneStyleDocument = this.ownerDocument;
      }
    }
    if (!changed.has('items') || (!this.pendingFocus && !this.pendingActions?.length)) return;
    this.scheduleAfterUpdate(() => {
      // A forwarded click can start a new palette update or disconnect the picker.
      for (const action of this.pendingActions?.splice(0) ?? []) {
        if (!this.pendingActions) break;
        action();
      }
      const pending = this.pendingFocus;
      this.pendingFocus = undefined;
      if (!pending || this.items.length === 0) return;
      if (!mayRestoreHostFocus(this, pending.origin)) return;
      const index = Math.min(pending.index, this.items.length - 1);
      const target = this.items[index]?.disabled ? this.tabbableIndex() : index;
      if (target >= 0) this.focusSwatch(target);
    }, 'restore-swatch-picker-focus');
  }

  /** A replacement swatch may have no button yet. Forward only to that occurrence, even if
   * the palette changes again before rendering. */
  private forwardToTabbable(action: 'click' | 'focus', options?: FocusOptions): void {
    const index = this.tabbableIndex();
    const option = this.items[index];
    if (!option) return;
    const run = (rendered: number) => {
      if (rendered < 0) return;
      const button = this.renderRoot.querySelector<HTMLElement>(`[part~="swatch"][data-index="${rendered}"]`);
      if (action === 'click') button?.click();
      else button?.focus(options);
    };
    const rendered = this.renderedIndex(index);
    if (rendered >= 0) {
      run(rendered);
      return;
    }
    if (!this.isConnected) return;
    const retainsFocus = action === 'focus' ? captureFocusContinuity(this) : undefined;
    (this.pendingActions ??= []).push(() => {
      if (!this.disabled && (!retainsFocus || retainsFocus())) run(this.renderedIndex(this.items.indexOf(option)));
    });
  }

  /** The one roving tab stop: the selected swatch, else the preserved live-palette position, moved
   *  to the first available swatch when that one is disabled. */
  private tabbableIndex(): number {
    const selectedIndex = this.resolveSelectedIndex();
    const index =
      selectedIndex !== -1
        ? selectedIndex
        : Math.min(this.fallbackTabbableIndex, Math.max(0, this.items.length - 1));
    return this.items[index]?.disabled ? this.items.findIndex((item) => !item.disabled) : index;
  }

  /** Activates the tabbable swatch, mirroring `<lr-switch>`'s identical `override click()`.
   *  Without this, `HTMLElement.prototype.click()` on the host is a no-op: no click handler is
   *  bound to the host itself, only to the individual `[part="swatch"]` buttons. */
  override click(): void {
    if (this.disabled || deferClick(this)) return;
    this.forwardToTabbable('click');
  }

  /** Moves focus to the tabbable swatch. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.cancelFocusReveal();
    if (this.disabled) return;
    this.forwardToTabbable('focus', options);
  }

  /** Removes focus from whichever swatch owns it, which a controlled `value` write can leave on a
   *  swatch other than the tabbable one. */
  override blur(): void {
    this.cancelFocusReveal();
    const focused = shadowFocusTarget(this);
    if (isElementNode(focused) && focused.part.contains('swatch')) (focused as HTMLElement).blur();
  }

  /** Returns the owned swatch that originated this keyboard event. A controlled `value` write can
   * move selection while real focus deliberately remains on a different occurrence, so selection
   * is only the fallback when neither the event path nor the current shadow focus identifies a
   * swatch. */
  private keyboardOriginIndex(event: KeyboardEvent): number | undefined {
    const fromEvent = event
      .composedPath()
      .find(
        (candidate): candidate is HTMLElement =>
          (candidate as Partial<Node>).nodeType === 1 &&
          (candidate as HTMLElement).part?.contains('swatch') === true &&
          (candidate as Element).getRootNode() === this.renderRoot
      );
    const focused = shadowFocusTarget(this);
    const candidate =
      fromEvent ??
      (focused?.part?.contains('swatch')
        ? (focused as HTMLElement)
        : undefined);
    if (!candidate) return this.resolveSelectedIndex();
    const index = this.liveIndex(candidate);
    return index < 0 ? undefined : index;
  }

  private onBaseClick = (event: MouseEvent): void => {
    const rawTarget = event.target as Partial<Node> | null;
    const element = isElementNode(rawTarget) ? rawTarget : rawTarget?.parentElement ?? null;
    const button = element?.closest<HTMLButtonElement>('[part~="swatch"]');
    if (!button || button.getRootNode() !== this.renderRoot || button.disabled) return;
    const index = this.liveIndex(button);
    const option = this.items[index];
    if (!option || option.disabled) return;
    this.select(option, index);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    // A swatch that already held focus when `disabled` flipped can still deliver key events even
    // though every button is now `disabled` and unfocusable, so the guard lives here too rather
    // than relying on the buttons alone.
    if (this.disabled || shouldIgnoreNavigationKey(e)) return;
    const navigable = this.items;
    if (navigable.length === 0) return;
    const current = this.keyboardOriginIndex(e);
    if (current === undefined) return;
    const targetIndex = resolveListMove(e.key, {
      count: navigable.length,
      current,
      orientation: 'both',
      direction: this.effectiveDirection,
      isAvailable: (index) => navigable[index]!.disabled !== true,
    }) ?? -1;
    if (targetIndex < 0 || this.renderedIndex(targetIndex) < 0) return;
    e.preventDefault();
    const target = navigable[targetIndex]!;
    // The request runs first, so a refused or redirected one leaves focus in place.
    const retainsFocus = captureFocusContinuity(this);
    if (this.select(target, targetIndex) && retainsFocus()) this.focusSwatch(this.items.indexOf(target));
  };

  private usesAutomaticGemstones(): boolean {
    return this.mode === 'gemstone' && this.items.some((item) => item.icon == null && !!item.gemstone);
  }

  protected override scheduleUpdate(): void | Promise<unknown> {
    const pending = this.usesAutomaticGemstones() ? loadSwatchGemstoneAssets() : undefined;
    if (pending) return pending.then(() => super.scheduleUpdate());
    return super.scheduleUpdate();
  }

  /** Values set before registration arrive during the first render, so what they need loads for a second one. */
  protected override firstUpdated(changed: PropertyValues<this>): void {
    super.firstUpdated(changed);
    if (this.usesAutomaticGemstones() && !getSwatchGemstoneAssets()) queueMicrotask(() => this.requestUpdate());
  }

  override render(): TemplateResult {
    const ariaLabel = hostAriaLabel(this) ?? nothing;
    // WAI-ARIA APG radiogroup: exactly one radio is ever tabbable. That's normally the checked
    // swatch, but a fresh/cleared picker (value === null) has no checked swatch -- fall back to
    // the most recently preserved live-palette position, initially the first swatch, so the
    // radiogroup stays keyboard-reachable.
    const selectedIndex = this.resolveSelectedIndex();
    const tabbableIndex = this.tabbableIndex();
    this.renderedItems = this.items;
    const gemstoneGlyph = this.mode === 'gemstone' ? getSwatchGemstoneAssets()?.gemstoneGlyph : undefined;
    return html`
      <div
        part="base"
        role="radiogroup"
        aria-label=${ariaLabel}
        @click=${this.onBaseClick}
        @keydown=${this.onKeyDown}
      >
        ${repeat(
          this.renderedItems,
          (option) => option,
          (option, index) => {
            const color = sanitizeCssColor(option.color);
            // The automatic gemstone glyph (no `icon` override) is the ONLY icon this picker
            // renders that is also `theme/gemstones.ts`'s own `gemstoneGlyph()` -- a consumer's
            // `icon` is always a custom shape, even one supplied while mode="gemstone". Only that
            // canonical glyph opts into the shared `gemstoneSelectedGlyphStyles` treatment below,
            // so a custom icon keeps its existing generic selected-icon shine untouched.
            const gemstoneAutoIcon =
              option.icon == null && option.gemstone && gemstoneGlyph
                ? gemstoneGlyph(color ?? 'currentColor')
                : null;
            const icon = option.icon ?? gemstoneAutoIcon;
            const isGemstoneGlyph = gemstoneAutoIcon !== null;
            return html`<button
              type="button"
              part=${index === selectedIndex ? 'swatch swatch-selected' : 'swatch'}
              data-index=${index}
              data-value=${option.value}
              role="radio"
              aria-checked=${index === selectedIndex ? 'true' : 'false'}
              aria-label=${option.label}
              title=${option.label}
              ?disabled=${this.disabled || option.disabled === true}
              tabindex=${index === tabbableIndex ? '0' : '-1'}
              style=${styleMap(color ? { '--lr-swatch-color': color } : {})}
            >
              ${icon
                ? renderInertPresentation(icon, {
                    part: 'swatch-icon',
                    gemstoneSelected:
                      isGemstoneGlyph && index === selectedIndex,
                  })
                : html`<span part="swatch-fill" aria-hidden="true"></span>`}
            </button>`;
          }
        )}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-swatch-picker': LyraSwatchPicker;
  }
}
