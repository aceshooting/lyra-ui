import { finiteCount } from '../../../internal/numbers.js';
import { declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { formControlSupportingState } from '../../../internal/form-control-template.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { html, nothing, type PropertyValues, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { LYRA_SIZE_VALUES } from '../../../internal/variant-values.js';
import type { LyraLabelDisplay, LyraLabelPlacement, LyraSize } from '../../../internal/variants.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { shouldIgnoreNavigationKey, resolveListMove } from '../../../internal/list-navigation.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { observeScrollOverflow } from '../../../internal/scroll-overflow.js';
import { scrollOverflowFadeStyles } from '../../../internal/scroll-overflow.styles.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { styles } from './segmented.styles.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';

export interface LyraSegmentedItem {
  value: string;
  label: string;
  /** Optional decorative leading visual rendered before the label. This is intentionally general
   *  content, not a square-icon-only field: SVG icons, flag glyphs, badges, and other
   *  natural-aspect-ratio Lit content are supported. It is rendered in inert, aria-hidden chrome,
   *  so it cannot provide an independent action or accessible name. */
  icon?: unknown;
  disabled?: boolean | undefined;
  /** Optional accessible name for the segment, for a short visible `label` ("FR") or an icon-only
   *  presentation. Unset, blank or non-string, the visible `label` names it. */
  ariaLabel?: string | undefined;
  /** Optional BCP 47 language of the segment's name, set as `lang` on the segment so assistive
   *  technology pronounces an option that names a language in that language ("Français"). */
  lang?: string | undefined;
  /** Optional native tooltip text for the segment, typically for icon-only items. It is caller
   *  data and is not localized. */
  title?: string | undefined;
}

/** A trimmed, non-blank string, or `undefined` for anything else. */
function optionalItemText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/** How `<lr-segmented>` lays out its segments: one horizontally scrolling row (`scroll`), rows
 *  that wrap (`wrap`), or a fixed-column grid (`grid`). */
export type LyraSegmentedLayout = 'scroll' | 'wrap' | 'grid';
const SEGMENTED_LAYOUT = literalSetConverter<LyraSegmentedLayout>(['scroll', 'wrap', 'grid'], 'scroll');

/** How a segment label breaks in the wrapping layouts: `'anywhere'` (default) may split inside a
 *  word when a segment is narrower than it, `'word'` wraps only between words. */
export type LyraSegmentedLabelBreak = 'anywhere' | 'word';
const SEGMENTED_LABEL_BREAK = literalSetConverter<LyraSegmentedLabelBreak>(['anywhere', 'word'], 'anywhere');

/** Which side of each segment's label its optional `icon` renders on. */
export type LyraSegmentedIconPlacement = 'start' | 'end';
const SEGMENTED_ICON_PLACEMENT = literalSetConverter<LyraSegmentedIconPlacement>(['start', 'end'], 'start');
const SEGMENTED_SIZE = literalSetConverter<LyraSize>(LYRA_SIZE_VALUES, 'm');
const SEGMENTED_LABEL_DISPLAY = literalSetConverter<LyraLabelDisplay>(['hidden', 'visible'], 'hidden');
const SEGMENTED_LABEL_PLACEMENT = literalSetConverter<LyraLabelPlacement>(['top', 'start'], 'top');

/** Detail of `lr-change-request`. */
export interface LyraSegmentedChangeRequestDetail {
  /** Value of the segment the user is selecting. */
  readonly value: string;
  /** The value `value` holds while the request dispatches. */
  readonly previousValue: string;
}

export interface LyraSegmentedEventMap {
  'lr-change-request': CustomEvent<LyraSegmentedChangeRequestDetail>;
  'lr-change': CustomEvent<{ value: string }>;
  'lr-activate': CustomEvent<{ value: string }>;
}

const MAX_SEGMENTED_ITEMS = 256;

const NOOP_CONTROLLER_METHOD = (): void => {};

const segmentedOverflowBatchByWindow = new WeakMap<Window, Set<() => void>>();
function scheduleSegmentedOverflow(host: HTMLElement, task: () => void): (() => void) | undefined {
  const view = host.ownerDocument.defaultView;
  if (!view) return undefined;
  let tasks = segmentedOverflowBatchByWindow.get(view);
  if (!tasks) {
    tasks = new Set();
    segmentedOverflowBatchByWindow.set(view, tasks);
    view.requestAnimationFrame(() => {
      const pending = segmentedOverflowBatchByWindow.get(view)!;
      segmentedOverflowBatchByWindow.delete(view);
      for (const run of pending) run();
    });
  }
  tasks.add(task);
  return () => {
    segmentedOverflowBatchByWindow.get(view)?.delete(task);
  };
}

const SEGMENTED_OVERFLOW_GEOMETRY_PROPS: ReadonlySet<PropertyKey> = new Set([
  'items',
  'layout',
  'size',
  'fullWidth',
  'iconOnly',
  'iconPlacement',
  'labelDisplay',
  'labelPlacement',
]);

/** First-valid-value-wins schema boundary. A segment's value is its selection, event, focus, and
 * keyed-render identity, so later duplicates cannot describe a second observable choice. */
function snapshotSegmentedItems(
  value: unknown, reportOmitted: (count: number) => void
): readonly Readonly<LyraSegmentedItem>[] {
  try {
    if (!Array.isArray(value)) return Object.freeze([]);
  } catch {
    return Object.freeze([]);
  }

  const seenValues = new Set<string>();
  const normalized: Readonly<LyraSegmentedItem>[] = [];
  let length = 0;
  try {
    const sourceLength = finiteCount(value.length);
    length = Math.min(sourceLength, MAX_SEGMENTED_ITEMS);
    reportOmitted(sourceLength - length);
  } catch {
    return Object.freeze(normalized);
  }
  for (let index = 0; index < length; index += 1) {
    try {
      const candidate: unknown = value[index];
      if (!candidate || typeof candidate !== 'object') continue;
      const record = candidate as Record<string, unknown>;
      const itemValue = record['value'];
      const label = record['label'];
      const disabled = record['disabled'];
      const icon = record['icon'];
      const ariaLabel = optionalItemText(record['ariaLabel']);
      const lang = optionalItemText(record['lang']);
      const title = optionalItemText(record['title']);
      if (
        typeof itemValue !== 'string' ||
        itemValue.length === 0 ||
        itemValue !== itemValue.trim() ||
        seenValues.has(itemValue) ||
        typeof label !== 'string' ||
        label.trim() === '' ||
        (disabled !== undefined && typeof disabled !== 'boolean')
      ) {
        continue;
      }
      seenValues.add(itemValue);
      normalized.push(
        Object.freeze({
          value: itemValue,
          label,
          ...(icon !== undefined ? { icon } : {}),
          ...(disabled !== undefined ? { disabled } : {}),
          ...(ariaLabel !== undefined ? { ariaLabel } : {}),
          ...(lang !== undefined ? { lang } : {}),
          ...(title !== undefined ? { title } : {}),
        })
      );
    } catch {
      // Malformed accessors are isolated to their record; valid neighbors still render.
    }
  }
  return Object.freeze(normalized);
}

/**
 * `<lr-segmented>` — a single-select button row with the WAI-ARIA APG `radiogroup` contract
 * built in: `role="radiogroup"`/`role="radio"`, roving tabindex, automatic activation (click or
 * arrow-key move both select immediately, like a native radio group), cyclic Arrow/Home/End
 * navigation among non-disabled items (ArrowDown/ArrowUp step like ArrowRight/ArrowLeft). First-party invention --
 * "choose exactly one of N labeled options, rendered as a button row" is ubiquitous
 * settings/filter-panel UI. Supports the library's shared `size` ladder, the same one
 * `<lr-select>`/`<lr-combobox>`/`<lr-input>` use, so it can sit flush beside those controls in a
 * toolbar at a matching height. The optional field caption is visually hidden by default;
 * `label-display="visible"` places it above the track using shared form-label typography.
 * A `label` slot replaces the label property's text in either display mode. A present host
 * `aria-label`, including an empty value, retains precedence on the radiogroup.
 * This composite is not form-associated; the caption does not add label-click behavior.
 *
 * Each item may carry an optional `ariaLabel` (the segment's accessible name, defaulting to its
 * visible `label`), `lang` (the language of that name, set on the segment) and `title` (a native
 * tooltip, typically for icon-only items). A compact language switcher uses all three:
 * `{ value: 'fr', label: 'FR', ariaLabel: 'Français', lang: 'fr', title: 'Français' }`.
 *
 * @customElement lr-segmented
 * @event lr-change-request - A user activation (click, or an Arrow/Home/End key) is
 *   about to select a segment whose value differs from `value`; `detail: { value, previousValue }`
 *   carries the proposed value while `value` still holds the current one. Cancelable: calling
 *   `preventDefault()` keeps the current selection, and neither `lr-change` nor `lr-activate`
 *   fires. A listener may instead resolve the request by assigning `value` itself, which also
 *   suppresses the built-in commit (no `lr-change`); when it assigns the proposed value, the
 *   activation still completes: focus moves to that segment and `lr-activate` fires. A listener
 *   that also prevented the request keeps `lr-activate` silent. Re-picking the current value
 *   never asks.
 * @event lr-change - Fired when the selected value changes via click or keyboard.
 *   `detail: { value }`.
 * @event lr-activate - Fired on every activation of a non-disabled segment -- a click, or
 *   an Arrow/Home/End key that lands on one -- whether or not the selection actually moved.
 *   `detail: { value }` carries the activated segment's own value. Bubbling and composed, so a host
 *   outside the shadow tree receives it. Not cancelable: it is a notification that the user picked a
 *   segment, not a veto point, and nothing in this component branches on it. Re-picking the current
 *   value is the case `lr-change` deliberately stays silent for (a re-submit, a re-fetch, a panel
 *   the host wants to reopen), and it is otherwise unobservable for keyboard activation, which
 *   produces no click. When an activation does move the selection, `lr-change` is emitted first, so
 *   a listener reading `value` from either event always sees the settled selection.
 * @method scrollToValue - `scrollToValue(value: string): void` — scroll the segment with the given
 *   `value` into view within the (possibly overflowing) track. Called automatically when `value`
 *   changes programmatically; exposed for the "reveal without selecting" case. Honors
 *   `prefers-reduced-motion`.
 * @slot label - Field caption; assigned content replaces the `label` property fallback.
 * @slot hint - Supporting text; assigned content replaces the `hint` property fallback.
 * @csspart form-control - The outer caption, track and hint wrapper.
 * @cssprop [--lr-form-control-font-size] - Size-tier font size for segment text.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-gap=var(--lr-space-xs)] - Space between the label above the
 *   field and the field.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @csspart form-control-label - The noninteractive field caption, visually hidden by default.
 * @csspart hint - Supporting text referenced by the radiogroup when supplied.
 * @csspart base - The `role="radiogroup"` root; the horizontal scroll owner in the default
 *   `layout="scroll"`, a wrapping row or a grid otherwise.
 * @csspart segment - A single `role="radio"` button with a 24×24 CSS pixel minimum box at every size tier.
 * @csspart segment-icon - Optional decorative visual supplied by the item's `icon` field, before the
 *   label or, with `icon-placement="end"`, after it.
 *   Content may have a natural aspect ratio and is not restricted to a square icon; it is inert and
 *   hidden from assistive technology, so it cannot provide an independent action or accessible name.
 * @csspart segment-label - The segment's label text.
 * @cssprop [--lr-scroll-fade-size=2rem] - Width of the fade at each horizontal scroll edge. The
 *   fade is applied only while the track actually overflows, so a row that fits is never dimmed.
 * @cssprop --lr-form-control-height - Shared control height used as the default minimum for the track at the current size.
 * @cssprop [--lr-segmented-track-min-height=var(--lr-form-control-height)] - Minimum height of the
 *   `base` track, taken from the `size` tier's shared control height; the `2.25rem` (36px) default
 *   applies at the unset/`m` size, matching `<lr-input>`/`<lr-select>`/`<lr-combobox>`'s own shared
 *   default-tier floor. The private default follows `size`; a public value inherited from an
 *   ancestor or set directly on the element remains authoritative in every tier.
 * @cssprop [--lr-segmented-track-height] - Exact height of the `base` track, pinning it at every
 *   `size` tier (sets both `block-size` and `min-block-size`) so the row can sit flush beside a
 *   hard-sized toolbar control. **Genuinely unset by default** — while unset each tier keeps its
 *   own `--lr-segmented-track-min-height` floor and the track grows with its content.
 * @cssprop [--lr-segmented-selected-bg=var(--lr-color-text)] - Background of the checked
 *   segment. The default is the inverse of the surface, so the state stays at least 3:1 against its
 *   container in every look and mode; when you override it, also set
 *   `--lr-segmented-selected-color` to a label colour that contrasts with your fill. Scoped to `[aria-checked='true']` only, so it never
 *   repaints a hovered unselected segment (which is what hijacking `--lr-color-surface` library-wide used to do).
 * @cssprop [--lr-segmented-selected-color=var(--lr-color-surface)] - Text color of the checked segment,
 *   paired with the default `--lr-segmented-selected-bg` fill.
 * @cssprop [--lr-segmented-selected-font-weight=var(--lr-font-weight-semibold)] - Font weight of the
 *   checked segment.
 * @cssprop [--lr-segmented-selected-shadow=var(--lr-shadow-xs)] - Box shadow lifting the checked
 *   segment off the track.
 * @cssprop [--lr-segmented-color=var(--lr-color-text-quiet)] - Resting text color of unselected segments.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Width of the start label column.
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Width below which the start label stacks above the track.
 * @cssprop [--lr-segmented-hover-color=var(--lr-color-text)] - Text color of a hovered segment that
 *   is neither checked nor disabled. Independent of the selected-state props above — recoloring the
 *   checked pill leaves this untouched.
 * @cssprop [--lr-segmented-hover-bg=transparent] - Background of a hovered segment that is neither
 *   checked nor disabled. Undeclared by default, so it falls back to the segment's own resting
 *   transparent background.
 * @cssprop [--lr-segmented-hover-shadow=none] - Box shadow of a hovered segment that is neither
 *   checked nor disabled. Undeclared by default, matching the segment's own resting absence of a
 *   shadow.
 * @cssprop [--lr-segmented-active-bg=color-mix(in oklab, var(--lr-segmented-hover-bg, transparent), var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 *   Background of a pressed segment that is neither checked nor disabled.
 * @cssprop [--lr-segmented-active-color=var(--lr-segmented-hover-color, var(--lr-color-text))] -
 *   Text color of a pressed segment that is neither checked nor disabled. Its default follows
 *   `--lr-segmented-hover-color` to preserve the established hover/pressed relationship; set this
 *   property to theme the pressed text independently.
 * @cssprop [--lr-segmented-segment-padding=var(--lr-form-control-padding-block) var(--lr-form-control-padding-inline)] -
 *   Each segment's padding, taken from the `size` tier's shared control padding.
 * @cssprop [--lr-segmented-font-size=var(--lr-form-control-font-size)] - Each segment's font size,
 *   taken from the `size` tier's shared control font size.
 * @cssprop [--lr-segmented-track-gap=var(--lr-size-0-125rem)] - Gap between segments.
 * @cssprop [--lr-segmented-segment-min-size=var(--lr-size-24px)] - Shorthand fallback for both
 *   `--lr-segmented-segment-min-inline-size` and `--lr-segmented-segment-min-block-size`. Raise it
 *   for a touch target; it never goes below the 24px floor.
 * @cssprop [--lr-segmented-segment-min-block-size=var(--lr-segmented-segment-min-size, var(--lr-size-24px))] -
 *   Minimum block size of each segment's hit area, floored at 24px.
 * @cssprop [--lr-segmented-segment-min-inline-size=var(--lr-segmented-segment-min-size, var(--lr-size-24px))] -
 *   Minimum inline size of each segment's hit area, floored at 24px.
 * @cssprop [--lr-segmented-segment-border=none] - Border shorthand of each segment button.
 * @cssprop [--lr-segmented-columns=3] - Column count of `layout="grid"`. Columns share the track
 *   width equally.
 * @cssprop [--lr-segmented-track-radius=var(--lr-radius)] - Track corner radius.
 * @cssprop [--lr-segmented-segment-radius=calc(var(--lr-form-control-radius) * 0.7)] - Each
 *   segment's own corner radius, independent of the track's.
 * @cssprop [--lr-segmented-track-padding=var(--lr-size-0-125rem)] - Track inset padding.
 * @cssprop [--lr-segmented-track-bg=transparent] - Background of the `base` track. Undeclared by
 *   default, matching its own current absence of a background.
 * @cssprop [--lr-segmented-icon-size=auto] - Box size (inline and block) of `[part='segment-icon']`
 *   for icon-chip treatments; unset keeps natural width up to `var(--lr-size-2-5rem)` and
 *   `var(--lr-size-1em)` block size.
 * @cssprop [--lr-segmented-icon-bg=transparent] - Background of `[part='segment-icon']`.
 * @cssprop [--lr-segmented-icon-color=inherit] - Foreground color of `[part='segment-icon']`.
 * @cssprop [--lr-segmented-icon-radius=0] - Corner radius of `[part='segment-icon']`.
 * @cssprop [--lr-segmented-icon-gap=var(--lr-space-xs)] - Spacing between `[part='segment-icon']`
 *   and `[part='segment-label']` (dropped in `icon-only` mode).
 * @cssprop [--lr-segmented-track-border-color=var(--lr-color-border)] - Border color of the `base`
 *   track.
 * @status stable
 * @since 4.0.0
 */
export class LyraSegmented extends LyraElement<LyraSegmentedEventMap> {
  static override styles = [LyraElement.styles, sizes, scrollOverflowFadeStyles, styles];
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part~="base"]'),
    () => Array.from(this.renderRoot.querySelectorAll('[part="hint"]:not([hidden])')),
  );

  private omitted = 0;
  private readonly itemsSnapshot = new SnapshotProperty<readonly Readonly<LyraSegmentedItem>[]>(
    Object.freeze([]),
    value => {
      this.omitted = 0;
      return snapshotSegmentedItems(value, count => { this.omitted = count; });
    },
  );

  /** Input positions beyond the 256-position limit on the latest assignment. */
  get omittedItems(): number { return this.omitted; }

  /** The button row's immutable, bounded items. Later duplicate values are ignored. */
  @property({ attribute: false })
  get items(): readonly LyraSegmentedItem[] {
    return this.itemsSnapshot.read();
  }
  set items(value: readonly LyraSegmentedItem[]) {
    this.itemsSnapshot.assign(this, 'items', value);
  }

  // A listener that answers `lr-change-request` by assigning `value` finishes before the
  // built-in commit runs; the guard records that it wrote at all, even the value already held.
  private readonly selectGuard = new VetoWriteGuard();
  private _value = '';

  /** The currently selected item's `value`. Removing the attribute, or assigning `null` or
   *  `undefined`, clears it to `''`.
   * @default '' */
  @property({ converter: declaredDefaultConverter('') })
  get value(): string { return this._value; }
  set value(next: string) {
    markVetoGuardWrite(this.selectGuard);
    const raw: unknown = next;
    this._value = typeof raw === 'string' ? raw : raw == null ? '' : String(raw);
  }

  /** Field caption and accessible-name fallback. Hidden visually unless `labelDisplay` is
   *  `'visible'`. Assigned `label` slot content replaces this text and names the radiogroup in
   *  either mode. A present host `aria-label`, including an empty value, wins for naming only. */
  @property() label = '';

  /** Shared field-caption display vocabulary. Only `'visible'` opts into visible label chrome;
   *  the default `'hidden'` preserves the existing track-only footprint. Unsupported values
   *  normalize to `'hidden'`.
   * @default 'hidden' */
  @property({ attribute: 'label-display', reflect: true, converter: SEGMENTED_LABEL_DISPLAY })
  get labelDisplay(): LyraLabelDisplay {
    return this._labelDisplay;
  }
  set labelDisplay(next: LyraLabelDisplay) {
    const normalized = SEGMENTED_LABEL_DISPLAY.normalizeReflected(this, 'label-display', next);
    const old = this._labelDisplay;
    if (old === normalized) return;
    this._labelDisplay = normalized;
    this.requestUpdate('labelDisplay', old);
  }
  private _labelDisplay: LyraLabelDisplay = 'hidden';

  /** Positions a visible caption above the track or at its inline start when space permits.
   *  Unsupported values, and removing the attribute, normalize to `'top'`.
   * @default 'top' */
  @property({ attribute: 'label-placement', reflect: true, converter: SEGMENTED_LABEL_PLACEMENT })
  get labelPlacement(): LyraLabelPlacement {
    return this._labelPlacement;
  }
  set labelPlacement(next: LyraLabelPlacement) {
    const normalized = SEGMENTED_LABEL_PLACEMENT.normalizeReflected(this, 'label-placement', next);
    const old = this._labelPlacement;
    if (old === normalized) return;
    this._labelPlacement = normalized;
    this.requestUpdate('labelPlacement', old);
  }
  private _labelPlacement: LyraLabelPlacement = 'top';

  /** Supporting text below the track, referenced by the radiogroup. The `hint` slot replaces it. */
  @property() hint = '';

  private readonly slotPresence = new SlotPresenceController(this);
  @state() private hasNativeLabelAssignment = false;
  @state() private hasNativeHintAssignment = false;

  private readonly syncNativeFieldAssignments = (): void => {
    const assigned = (name: string): boolean => {
      const slot = this.renderRoot?.querySelector<HTMLSlotElement>(`slot[name="${name}"]`);
      if (slot) return slot.assignedNodes().length > 0;
      return Array.from(this.children).some(child => child.getAttribute('slot') === name);
    };
    this.hasNativeLabelAssignment = assigned('label');
    this.hasNativeHintAssignment = assigned('hint');
  };

  override connectedCallback(): void {
    super.connectedCallback();
    this.updateBrowserDerivedState(this.syncNativeFieldAssignments);
    if (this.hasUpdated && this.layout === 'scroll') {
      this.scrollOverflow.syncObserver();
      this.scrollOverflowActive = true;
      if (this.items.length > 0) this.scheduleScrollOverflow();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.cancelOverflowSchedule?.();
    this.cancelOverflowSchedule = undefined;
    if (this.scrollOverflowActive) {
      this.scrollOverflow.hostDisconnected();
      this.scrollOverflowActive = false;
    }
  }

  private readonly onFieldSlotChange = (): void => {
    this.updateBrowserDerivedState(this.syncNativeFieldAssignments);
  };

  /** Disables the whole control: the radiogroup and every segment report `aria-disabled`, and
   *  neither pointer nor keyboard selects. Each item's own `disabled` is unaffected. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Visual size, on the library's shared ladder — the same `--lr-form-control-*` scale
   *  `<lr-input>`/`<lr-select>`/`<lr-combobox>`/`<lr-button>` use, so a row of mixed controls at one
   *  `size` lines up. Accepts both spellings of every tier: `2xs`/`xs`/`s`/`m`/`l`/`xl` and Web
   *  Awesome's `small`/`medium`/`large`, so migrating either way is a tag rename. Reflects as the
   *  `size` attribute. Unsupported values, and removing the attribute, normalize to `'m'`.
   *  @default 'm' */
  @property({ converter: SEGMENTED_SIZE, reflect: true })
  get size(): LyraSize {
    return this._size;
  }
  set size(next: LyraSize) {
    const normalized = SEGMENTED_SIZE.normalizeReflected(this, 'size', next);
    const old = this._size;
    if (old === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', old);
  }
  private _size: LyraSize = 'm';

  /** Segment layout. `'scroll'` (default) keeps one row that scrolls horizontally with edge fades;
   *  `'wrap'` breaks segments onto as many rows as the width needs; `'grid'` places them in
   *  `--lr-segmented-columns` equal columns. `'wrap'` and `'grid'` never scroll, drop the edge
   *  fade, let long labels wrap, and keep the track's height free to grow. Arrow keys follow
   *  reading order in every layout: ArrowRight/ArrowLeft step along a row and continue onto the
   *  next or previous row, mirrored under RTL. Unsupported values normalize to `'scroll'`.
   *  Reflects as the `layout` attribute. */
  @property({ converter: SEGMENTED_LAYOUT, reflect: true })
  get layout(): LyraSegmentedLayout {
    return this._layout;
  }
  set layout(next: LyraSegmentedLayout) {
    const normalized = SEGMENTED_LAYOUT.normalizeReflected(this, 'layout', next);
    const old = this._layout;
    if (old === normalized) return;
    this._layout = normalized;
    this.requestUpdate('layout', old);
  }
  private _layout: LyraSegmentedLayout = 'scroll';

  /** How a segment's label breaks in `layout="wrap"` and `layout="grid"`. `'anywhere'` (default)
   *  lets a long label split inside a word to fit a narrow segment. `'word'` keeps words whole:
   *  the label wraps only between words and each segment is at least as wide as its longest word.
   *  `layout="scroll"` never wraps labels, so it ignores this. Unsupported values normalize to
   *  `'anywhere'`. Reflects as the `label-break` attribute. */
  @property({ converter: SEGMENTED_LABEL_BREAK, attribute: 'label-break', reflect: true })
  get labelBreak(): LyraSegmentedLabelBreak {
    return this._labelBreak;
  }
  set labelBreak(next: LyraSegmentedLabelBreak) {
    const normalized = SEGMENTED_LABEL_BREAK.normalizeReflected(this, 'label-break', next);
    const old = this._labelBreak;
    if (old === normalized) return;
    this._labelBreak = normalized;
    this.requestUpdate('labelBreak', old);
  }
  private _labelBreak: LyraSegmentedLabelBreak = 'anywhere';

  /** Visually hides each segment's text label while preserving it as the accessible name,
   *  centring any icon inside the segment without trailing icon margin. Reflects as `icon-only`.
   *  @default false */
  @property({ type: Boolean, attribute: 'icon-only', reflect: true }) iconOnly = false;

  /** Side of the label each item's `icon` renders on: `'start'` (default) before it, `'end'` after
   *  it, both logical so they follow the writing direction. Unsupported values normalize to
   *  `'start'`. Reflects as the `icon-placement` attribute. */
  @property({ converter: SEGMENTED_ICON_PLACEMENT, attribute: 'icon-placement', reflect: true })
  get iconPlacement(): LyraSegmentedIconPlacement {
    return this._iconPlacement;
  }
  set iconPlacement(next: LyraSegmentedIconPlacement) {
    const normalized = SEGMENTED_ICON_PLACEMENT.normalizeReflected(this, 'icon-placement', next);
    const old = this._iconPlacement;
    if (old === normalized) return;
    this._iconPlacement = normalized;
    this.requestUpdate('iconPlacement', old);
  }
  private _iconPlacement: LyraSegmentedIconPlacement = 'start';

  /** Stretches the control across its container and grows the segments to share the spare width,
   *  in every `layout`. A `'scroll'` row whose segments no longer fit still scrolls. Off by default,
   *  so the control keeps its content width. Reflects as the `full-width` attribute. */
  @property({ type: Boolean, attribute: 'full-width', reflect: true }) fullWidth = false;

  constructor() {
    super();
    // The accessor-backed defaults still reflect.
    this.requestUpdate('layout', undefined);
    this.requestUpdate('labelBreak', undefined);
    this.requestUpdate('labelDisplay', undefined);
    this.requestUpdate('labelPlacement', undefined);
    this.requestUpdate('size', undefined);
  }

  @state() private selectedItem?: Readonly<LyraSegmentedItem>;

  private rehomeSegmentFocus = false;

  private readonly overflowHost: ReactiveControllerHost = {
    addController: NOOP_CONTROLLER_METHOD,
    removeController: NOOP_CONTROLLER_METHOD,
    requestUpdate: NOOP_CONTROLLER_METHOD,
    updateComplete: Promise.resolve(true),
  };

  /** Gates the [part="base"] edge fade on the track genuinely overflowing, with one-sided/RTL-aware
   *  logical-edge state -- see --lr-scroll-fade-size and segmented.styles.ts. Driven via a manual
   *  proxy host and shared per-window rAF batch so unrelated toggles (disabled/hint) and sibling
   *  mounts never force synchronous layouts inside `updated()`. */
  private scrollOverflow = observeScrollOverflow(
    this.overflowHost,
    () => (this.layout === 'scroll' ? this.renderRoot.querySelector('[part="base"]') : null),
    undefined,
    (measure) => {
      if (this.items.length > 0) measure();
    },
  );
  private scrollOverflowActive = false;
  private cancelOverflowSchedule?: () => void;

  private readonly flushScrollOverflow = (): void => {
    this.cancelOverflowSchedule = undefined;
    if (!this.isConnected || this.layout !== 'scroll' || this.items.length === 0) return;
    this.scrollOverflow.hostUpdated();
    this.scrollOverflow.observeExtra(
      this.renderRoot.querySelectorAll('[part="segment"]'),
      'border-box',
    );
    this.scrollOverflowActive = true;
  };

  private scheduleScrollOverflow(): void {
    this.cancelOverflowSchedule?.();
    this.cancelOverflowSchedule = scheduleSegmentedOverflow(this, this.flushScrollOverflow);
  }

  /** Returns false when a `lr-change-request` listener refused or redirected it. */
  private select(item: Readonly<LyraSegmentedItem>): boolean {
    if (item.disabled || this.disabled) return false;
    let committedItem = item;
    if (item !== this.selectedItem) {
      if (item.value === this.value) {
        this.selectedItem = item;
      } else {
        const connected = this.isConnected;
        let committed = false;
        const request = requestThenCommit({
          requestDetail: { value: item.value, previousValue: this.value },
          emitRequest: (detail, init: { cancelable: true }) =>
            this.emit('lr-change-request', detail, init),
          guard: this.selectGuard,
          commit: () => {
            // A listener may have replaced `items` (removing or disabling this segment) or moved
            // the control out of the document; commit only a segment that is still selectable.
            const current = this.items.find((candidate) => candidate.value === item.value);
            if (!current || current.disabled || this.disabled || this.isConnected !== connected) return;
            committed = true;
            committedItem = current;
            this.selectedItem = current;
            this.value = current.value;
            this.emit('lr-change', { value: current.value });
          },
        });
        if (this.value !== item.value) return false;
        if (!committed) {
          // The listener resolved the request itself by writing the proposed value: the same
          // selection, provided the segment is still selectable. Any other outcome stays refused.
          const current = this.items.find((candidate) => candidate.value === item.value);
          if (!current || current.disabled || this.disabled || this.isConnected !== connected) return false;
          committedItem = current;
          this.selectedItem = current;
          // A listener that also prevented the request made the change on its own terms: the segment
          // is selected, so focus follows, but the refused activation is not announced.
          if (request.defaultPrevented) return true;
        }
      }
    }
    if (this.isConnected && !this.disabled && this.value === item.value && this.items.includes(committedItem)) {
      this.emit('lr-activate', { value: item.value });
    }
    return true;
  }

  private segmentButtonAt(index: number): HTMLElement | null {
    return this.renderRoot.querySelector(
      `[part="segment"][data-index="${index}"]`
    ) as HTMLElement | null;
  }

  private tabbableSegment(): HTMLButtonElement | null {
    if (this.disabled) return null;
    return this.shadowRoot?.querySelector<HTMLButtonElement>('[part="segment"][tabindex="0"]:not([aria-disabled="true"])') ?? null;
  }

  /** Focuses the enabled segment that owns the group’s roving tab stop. */
  override focus(options?: FocusOptions): void {
    if (!this.deferFocusUntilRendered(options)) this.tabbableSegment()?.focus(options);
  }

  /** Removes focus from the currently focused segment. */
  override blur(): void {
    const active = shadowFocusTarget(this);
    if (active?.getAttribute('part') === 'segment') (active as HTMLButtonElement).blur();
  }

  /** Activates the enabled segment that owns the roving tab stop. */
  override click(): void {
    this.tabbableSegment()?.click();
  }

  private focusItem(index: number): void {
    // Keyboard nav already reveals the focused segment implicitly (native focus() scrolls it into
    // view). scrollToValue below closes the equivalent gap for programmatic `value` changes.
    this.segmentButtonAt(index)?.focus();
  }

  /** Scroll the segment with the given `value` into view within the (possibly overflowing) track.
   *  Public so a consumer can reveal a segment without selecting it. Scrolls only the track. */
  scrollToValue(value: string): void {
    const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    const segment = this.segmentButtonAt(this.items.findIndex((item) => item.value === value));
    if (!base || !segment) return;
    const track = base.getBoundingClientRect();
    const rect = segment.getBoundingClientRect();
    const scale = layoutScale(base).x;
    const start = track.left + base.clientLeft * scale;
    const end = start + base.clientWidth * scale;
    const left = rect.left < start ? rect.left - start : Math.max(0, rect.right - end);
    if (left) base.scrollBy({ left: left / scale, behavior: motionScrollBehavior(this) });
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // A segment's label, image or padding can change scroll reachability without resizing the track.
    // Observe the segments' border boxes with the same observer as the track, coalesced per window
    // frame and skipped when the layout is non-scrolling, empty, or only non-geometric props changed.
    if (this.layout !== 'scroll') {
      this.cancelOverflowSchedule?.();
      this.cancelOverflowSchedule = undefined;
      if (this.scrollOverflowActive) {
        this.scrollOverflow.hostDisconnected();
        this.scrollOverflowActive = false;
      }
    } else {
      this.scrollOverflow.syncObserver();
      this.scrollOverflowActive = true;
      if (this.items.length === 0) {
        this.cancelOverflowSchedule?.();
        this.cancelOverflowSchedule = undefined;
      } else if (
        changed.has('items') ||
        [...changed.keys()].some((key) => SEGMENTED_OVERFLOW_GEOMETRY_PROPS.has(key))
      ) {
        this.scheduleScrollOverflow();
      }
    }
    if (this.rehomeSegmentFocus) {
      this.rehomeSegmentFocus = false;
      // With no enabled segment left (the control or every item disabled), focus leaves the group
      // rather than resting on an aria-disabled segment that no key can act on.
      const survivor = this.tabbableSegment();
      if (survivor) survivor.focus();
      else this.blur();
    }
    // Reveal a programmatically-changed selection. Guard the first render so an initial mount
    // never scrolls an ancestor page to the selected segment. Keyboard-driven changes already
    // reveal via focusItem()'s focus(), and re-scrolling there is harmless/idempotent.
    if (
      changed.has('value') &&
      changed.get('value') !== undefined &&
      this.value
    ) {
      this.scrollToValue(this.value);
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (
      (changed.has('items') || (changed.has('disabled') && this.disabled)) &&
      shadowFocusTarget(this)?.getAttribute('part') ===
        'segment'
    ) {
      this.rehomeSegmentFocus = true;
    }
    if (
      changed.has('value') ||
      (changed.has('items') &&
        (!this.selectedItem ||
          !this.items.includes(this.selectedItem) ||
          this.selectedItem.value !== this.value ||
          this.selectedItem.disabled))
    ) {
      this.selectedItem = this.items.find(
        (item) => item.value === this.value && !item.disabled
      );
    }
  }

  /** Resolves the physical occurrence that originated keyboard input before consulting controlled
   * selection. An unselected group makes value-derived origin ambiguous,
   * while the event path and real shadow focus retain the exact rendered index. */
  private keyboardOriginIndex(event: KeyboardEvent): number {
    const fromEvent = event
      .composedPath()
      .find(
        (candidate): candidate is HTMLElement =>
          (candidate as Partial<Node>).nodeType === 1 &&
          (candidate as Partial<Element>).getAttribute?.('part') ===
            'segment' &&
          (candidate as Element).getRootNode() === this.renderRoot
      );
    const focused = shadowFocusTarget(this);
    const candidate =
      fromEvent ??
      (focused?.getAttribute('part') === 'segment'
        ? (focused as HTMLElement)
        : undefined);
    const index = Number(candidate?.dataset['index']);
    return Number.isInteger(index) && index >= 0 && index < this.items.length
      ? index
      : -1;
  }

  private onBaseClick = (event: MouseEvent): void => {
    const rawTarget = event.target as Partial<Node> | null;
    const element = isElementNode(rawTarget) ? rawTarget : rawTarget?.parentElement ?? null;
    const button = element?.closest<HTMLButtonElement>('[part="segment"]');
    if (!button || button.getRootNode() !== this.renderRoot) return;
    const index = Number(button.dataset['index']);
    if (!Number.isInteger(index) || index < 0 || index >= this.items.length) return;
    const item = this.items[index];
    if (!item || item.disabled || this.disabled) return;
    this.select(item);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.disabled || e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    const navigable = this.items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => !item.disabled);
    if (navigable.length === 0) return;
    const focusedIndex = this.keyboardOriginIndex(e);
    const selectedIndex = this.items.indexOf(this.selectedItem!);
    const originIndex = focusedIndex >= 0 ? focusedIndex : selectedIndex;
    // A fresh group deliberately makes its first available item the sequential entry point. Its
    // first arrow press selects that entry (the long-standing APG behavior); a consumer that has
    // explicitly moved focus to a different `tabindex=-1` occurrence has supplied a real origin
    // and must advance from there instead.
    const currentIndex =
      selectedIndex < 0 && this.segmentButtonAt(originIndex)?.tabIndex === 0
        ? -1
        : navigable.findIndex(({ index }) => index === originIndex);
    // The track's CSS direction determines the physical order of its segments.
    const track = e.currentTarget as HTMLElement;
    const direction = e.key === 'ArrowLeft' || e.key === 'ArrowRight'
      ? track.ownerDocument.defaultView?.getComputedStyle?.(track).direction
      : undefined;
    const targetIndex = resolveListMove(e, {
      count: navigable.length,
      current: currentIndex,
      orientation: 'both',
      direction: direction === 'ltr' || direction === 'rtl' ? direction : this.effectiveDirection,
    });
    if (targetIndex === null) return;
    e.preventDefault();
    const target = navigable[targetIndex]!;
    const retainsFocus = captureFocusContinuity(this);
    if (this.select(target.item) && retainsFocus()) this.focusItem(target.index);
  };

  override adoptedCallback(): void {
    // Adoption always follows a disconnect, which already released the scroll measurement.
    super.adoptedCallback();
    this.hostDescription.adopted();
    if (this.isConnected && this.hasUpdated && this.layout === 'scroll' && this.items.length > 0) {
      this.scheduleScrollOverflow();
    }
  }

  private renderSegmentIcon(item: Readonly<LyraSegmentedItem>): unknown {
    return item.icon !== undefined
      ? html`<span part="segment-icon" aria-hidden="true" inert>${item.icon}</span>`
      : nothing;
  }

  override render(): TemplateResult {
    const hostLabel = hostAriaLabel(this);
    const hasLabelSlot = this.hasNativeLabelAssignment || this.slotPresence.has('label');
    const hasLabel = hasLabelSlot || normalizeLabel(this.label) !== undefined;
    const { hasHint, hintId, describedBy } = formControlSupportingState({
      idPrefix: 'segmented', hint: this.hint, withHint: this.hasNativeHintAssignment,
      presence: { has: name => name === 'hint' && this.slotPresence.has(name) },
    });
    const ariaLabel = hostLabel ?? (hasLabelSlot ? nothing : normalizeLabel(this.label) ?? nothing);
    // WAI-ARIA APG radiogroup: exactly one non-disabled radio is ever tabbable.
    // That's normally the checked item, but a fresh/cleared radiogroup has no
    // checked item at all -- falling back to `item.value === this.value` alone
    // would then match nothing and drop every button out of the tab order, so
    // fall back to the first non-disabled item when nothing is selected (or the
    // selected value doesn't match a current, non-disabled item).
    const selectedIndex = this.items.indexOf(this.selectedItem!);
    const fallbackSelectedIndex =
      selectedIndex >= 0
        ? selectedIndex
        : this.items.findIndex(
            (item) => item.value === this.value && !item.disabled
          );
    const tabbableIndex =
      fallbackSelectedIndex !== -1
        ? fallbackSelectedIndex
        : this.items.findIndex((item) => !item.disabled);
    return html`
      <div part="form-control">
        <div id="segmented-label" part="form-control-label" ?hidden=${!hasLabel}
          ><slot name="label" @slotchange=${this.onFieldSlotChange}>${this.label}</slot></div
        >
        <div
          part="base"
          role="radiogroup"
          aria-label=${ariaLabel}
          aria-labelledby=${hostLabel === null && hasLabelSlot ? 'segmented-label' : nothing}
          aria-describedby=${describedBy ?? nothing}
          aria-disabled=${this.disabled ? 'true' : 'false'}
          @click=${this.onBaseClick}
          @keydown=${this.onKeyDown}
        >
          ${repeat(
            this.items,
            (item) => item.value,
            (item, index) => html`<button
              type="button"
              part="segment"
              data-value=${item.value}
              data-index=${index}
              role="radio"
              aria-checked=${index === fallbackSelectedIndex ? 'true' : 'false'}
              aria-disabled=${item.disabled || this.disabled ? 'true' : 'false'}
              tabindex=${!this.disabled && index === tabbableIndex ? '0' : '-1'}
              aria-label=${item.ariaLabel ?? nothing}
              lang=${item.lang ?? nothing}
              title=${item.title ?? nothing}
            >${this.iconPlacement === 'end' ? nothing : this.renderSegmentIcon(item)}<span part="segment-label"><span class="segment-label-text">${item.label}</span><span class="segment-label-reserve" aria-hidden="true" data-label=${item.label}></span></span>${this.iconPlacement === 'end' ? this.renderSegmentIcon(item) : nothing}</button>`
          )}
        </div>
        <div id=${hintId} part="hint" ?hidden=${!hasHint}
          ><slot name="hint" @slotchange=${this.onFieldSlotChange}>${this.hint}</slot></div
        >
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-segmented': LyraSegmented;
  }
}
