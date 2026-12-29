import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { HostChildrenObserver } from '../../../internal/owned-observer.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { activatePassiveOverlay, type PassiveOverlayHandle } from '../../../internal/passive-overlay.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  activeFocusFromHost,
  shadowFocusTarget,
} from '../../../internal/active-element.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  isComposedFocusAvailable,
  repairComposedFocus,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import { chevronIcon } from '../../../internal/icons.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { isModifiedLinkClick } from '../../../internal/key-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { composedAccessibilityText } from '../../../internal/accessibility-visibility.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { claimIconOnly, movesMatchingElement, releaseIconOnly } from '../../../internal/icon-only-ownership.js';
import { literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { tag } from '../../../internal/prefix.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import {
  deferredPlace as place,
  syncTopLayerRelease,
  topLayerPlacement,
} from '../../../internal/anchored-overlay-runtime.js';
import { resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { styles } from './app-rail-item.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_appRailItemToggle } from '../../../internal/default-strings/layout.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraAppRailItemToggleDetail {
  /** Whether the item's `children` are (or, on the request, would be) shown. */
  expanded: boolean;
}

/** Which edge of the row `[part="toggle"]` sits on. */
export type LyraAppRailItemTogglePlacement = 'start' | 'end';

/** Which element paints the hover, press and current fills. */
export type LyraAppRailItemHighlight = 'base' | 'row';

const ITEM_TOGGLE_PLACEMENT = literalSetConverter<LyraAppRailItemTogglePlacement>(['start', 'end'], 'end');
const ITEM_HIGHLIGHT = literalSetConverter<LyraAppRailItemHighlight>(['base', 'row'], 'base');

export interface LyraAppRailItemEventMap {
  'lr-activate': CustomEvent<{ item: LyraAppRailItem }>;
  'lr-toggle-request': CustomEvent<LyraAppRailItemToggleDetail>;
  'lr-toggle': CustomEvent<LyraAppRailItemToggleDetail>;
}

/**
 * `<lr-app-rail-item>` — an explicit icon/label navigation item for
 * `<lr-app-rail>`. The rail sets its `icon-only` attribute as the viewport
 * changes, keeping the label available to assistive technology while removing
 * it from the visual layout. `[part="base"]` resolves to a square hit target
 * (matching the icon-button footprint used elsewhere in this library) while
 * `icon-only`, instead of stretching across the rail's icon column.
 * A host `aria-label` is forwarded by attribute presence to the internal
 * focusable link or button, including an explicitly empty value.
 * When a focused link/button is replaced, focus follows an available replacement. If the new
 * owner is disabled or inert, focus returns to the available element that led into the item, or
 * to the stable owning rail surface when there is no return target; a newer external focus move
 * always wins.
 *
 * An item may own its own expandable child list -- the treeitem-with-link pattern used by
 * repository trees, Notion-style page trees and IDE explorers, where the row itself is a
 * destination and a SEPARATE disclosure expands that one item's own nested rows beneath it.
 * `<lr-app-rail-group>` cannot express this: its collapsible heading IS the toggle, so nesting a
 * navigable link inside it would put an interactive element inside a button. Slotting one or more
 * `<lr-app-rail-item>`s into `children` instead renders a built-in disclosure -- a SIBLING of
 * `[part="base"]`, never nested inside it, so the link keeps navigating on its own and the
 * disclosure keeps toggling on its own; clicking one never triggers the other. The disclosure
 * carries `aria-expanded`/`aria-controls` and a localized accessible name interpolating this
 * item's own label, mirroring `<lr-app-rail-group>`'s collapsible contract for event name, detail
 * shape and cancelable request/commit semantics exactly (see `lr-toggle-request`/`lr-toggle`
 * below). An item with nothing slotted into `children` renders no disclosure and no extra
 * wrapper -- byte-identical to an item with no children slot at all.
 *
 * `icon-only` forwards onto every `<lr-app-rail-item>` this item DIRECTLY owns through `children`,
 * exactly how `<lr-app-rail-group>` forwards onto the items and nested groups it owns -- so a
 * nested item's own icon/label presentation tracks the rail's presentation without the rail
 * reaching through two hosts. Icon-only presentation hides the disclosure and nested list while
 * keeping expanded unchanged. If a hidden control held focus, the visible parent item receives it.
 * There is no ancestor-current treatment: `<lr-app-rail-group>` has no equivalent concept for a
 * group containing the current item, so none is invented here either -- a current descendant
 * stays perceivable only through its own `current` property, exactly as an unnested item would.
 *
 * Inside an `<lr-bottom-nav>` the item is `stacked`: icon above label, with `meta` as a badge at the
 * icon's corner.
 *
 * @attribute icon-only - Presents the item as an icon tile with its label visually clipped and
 *   shown in a tooltip. The owning rail or parent item sets it; it is not reflected from a property.
 * @customElement lr-app-rail-item
 * @slot - The visible navigation label.
 * @slot start - The leading decorative icon. Its flattened subtree is inert and hidden from
 *   assistive technology; the default slot or host `aria-label` names the internal control.
 * @slot meta - Secondary trailing text such as an unread count or a keyboard shortcut. A sibling
 *   of the link or button, separate from its accessible name. Visually clipped in `icon-only`
 *   mode unless `overlay-meta` is set. Use non-interactive content with text that explains the
 *   count or status for assistive technology when opting into the overlay.
 * @slot end - Trailing controls or adornments -- an overflow menu trigger, a status badge. Also a
 *   sibling of the internal link/button (the same shape `<lr-details>` uses for its
 *   `header-actions`), so a slotted control keeps its own click, keyboard activation and focus
 *   order instead of being swallowed by the item's own activation target. Unlike `meta` it stays
 *   visible in `icon-only` mode. Reserve rail width for twice the nav padding plus the icon
 *   square, item gap and end content; a 1.5rem end badge needs 5.5rem at default tokens.
 * @slot children - Nested `<lr-app-rail-item>`s disclosed beneath this item. Rendering anything
 *   into this slot grows a built-in disclosure button (`[part="toggle"]`) as a sibling of
 *   `[part="base"]`; leaving it empty renders neither the disclosure nor `[part="children"]`.
 * @event lr-activate - The item's own enabled base link or button was activated. Bubbles with `detail: { item: LyraAppRailItem }`.
 * @event lr-toggle-request - Cancelable proposal emitted before `expanded` changes from the
 *   built-in disclosure. Call `preventDefault()` to keep the current state, or assign `expanded`
 *   from the listener to resolve it yourself -- a write during the dispatch suppresses the default
 *   commit even when it assigns the value the property already held. Not emitted for a direct
 *   `expanded` write. `detail: LyraAppRailItemToggleDetail` (`{ expanded }` carries the proposed state,
 *   matching `<lr-app-rail-group>`'s identical event name and detail shape exactly, so a listener
 *   bound to both components' `lr-toggle-request` need not branch on which fired).
 * A listener handling only this disclosure can filter on `event.target === event.currentTarget`.
 * @event lr-toggle - The item finished expanding or collapsing its `children`. Non-cancelable,
 *   emitted after `expanded` is written, and never emitted for a vetoed or listener-resolved
 *   request. `detail: LyraAppRailItemToggleDetail` — `expanded` is the settled state.
 * @csspart row - The wrapper around `[part="base"]`, `[part="meta"]`, `[part="end"]` and
 *   `[part="toggle"]`. With `highlight="row"` it paints the hover, press and current fills across
 *   all of them, while each control inside keeps its own activation and focus order.
 * @csspart base - The link or button receiving focus and activation.
 * @csspart icon - The icon wrapper. Hidden while nothing is slotted into `start`, so an item without
 *   an icon reserves no icon column and no gap before its label.
 * @csspart label - The label wrapper; visually clipped in icon-only mode.
 * @csspart current-indicator - A decorative inline indicator rendered only while the item is
 *   `current`/`aria-current="page"`, mirroring `<lr-conversation-item>`'s shipped
 *   `active-indicator` part.
 * @csspart meta - The wrapper around the `meta` slot. Hidden while nothing is slotted into it, so an item without secondary text renders no meta wrapper.
 * @csspart end - The wrapper around the `end` slot, following `[part="meta"]`. Hidden while empty
 *   for the same reason.
 * @csspart toggle - The disclosure control, hidden in icon-only and rendered only with content in
 *   `children`. A sibling of `[part="base"]`, never nested inside it, so activating one never
 *   triggers the other. `toggle-placement` puts it after `[part="end"]` (`end`) or before
 *   `[part="base"]` (`start`). Carries `aria-expanded` in both states and `aria-controls` pointing at
 *   `[part="children"]`'s id; its accessible name is a localized `this.localize()` template
 *   interpolating this item's own label, with no literal fallback.
 * @csspart toggle-icon - The wrapper around the disclosure chevron. Direction-aware through this
 *   wrapper's own `transform`, never a second mirrored glyph -- mirrors
 *   `<lr-app-rail-group>`'s `[part="toggle-icon"]`.
 * @csspart children - The nested list, hidden in icon-only while preserving expanded. Rendered only while something is
 *   slotted into `children`; hidden (but present, so `aria-controls` keeps resolving) while
 *   `expanded` is `false`.
 * @csspart tooltip - The hover or keyboard-focus label flyout, only rendered while `tooltip` is
 *   set, the item is `icon-only`, and it is hovered or keyboard-focused.
 * @cssprop [--lr-app-rail-item-current-bg=var(--lr-color-brand-quiet)] - Background of the
 *   `current`/`aria-current="page"` item. Scoped to `[aria-current='page']` only and declared as an
 *   inline `var()` fallback (never on `:host`), so setting it on the element or an ancestor recolors
 *   only the current item without hijacking the library-wide `--lr-color-brand-quiet` token.
 * @cssprop [--lr-app-rail-item-current-color=var(--lr-color-brand)] - Text/icon color of the
 *   `current`/`aria-current="page"` item, at rest and hovered. A pressed current item uses it when
 *   `--lr-app-rail-item-active-color` is unset. Unset, a hovered or pressed current item uses
 *   `var(--lr-color-brand-on-quiet)`.
 * @cssprop [--lr-app-rail-item-font-weight=inherit] - Font weight of the resting link or button.
 * @cssprop [--lr-app-rail-item-current-font-weight=var(--lr-font-weight-semibold)] - Font weight
 *   of the `current`/`aria-current="page"` item, decoupled from the shared
 *   `--lr-font-weight-semibold` token so retheming it does not repaint every other semibold
 *   element on the page. Mirrors `<lr-stepper>`'s `--lr-stepper-current-font-weight` and
 *   `<lr-segmented>`'s `--lr-segmented-selected-font-weight`.
 * @cssprop [--lr-app-rail-item-current-indicator-color=var(--lr-color-brand)] - Color of the
 *   decorative `[part="current-indicator"]` while current.
 * @cssprop [--lr-app-rail-item-current-indicator-width=var(--lr-size-2px)] - Inline size of
 *   `[part="current-indicator"]` while current.
 * @cssprop [--lr-app-rail-item-current-indicator-inset-inline=0 auto] - Logical inline-start and
 *   inline-end insets for `[part="current-indicator"]`; set `auto 0` to place it at inline-end.
 * @cssprop [--lr-app-rail-item-current-indicator-display] - `[part="current-indicator"]`'s
 *   `display` while `icon-only`. Unset (the default), the indicator is suppressed there -- a
 *   full-height edge bar on the square icon-only tile reads as a rendering glitch. Set to `block`
 *   (or any non-`none` display) to restore it. Full presentation is unaffected either way; its own
 *   `[part="current-indicator"]` rule declares no `display` at all.
 * @cssprop [--lr-app-rail-item-current-ring] - `box-shadow` on `[part="base"]` while
 *   `current`/`aria-current="page"`. Unset, icon-only gets an inset ring by default -- the
 *   non-color-only signal that replaces the indicator bar suppressed there (WCAG 1.4.1); full
 *   presentation, which already conveys current state through the indicator bar and
 *   `--lr-app-rail-item-current-font-weight`, stays ring-free (`none`) by default. Setting this
 *   token explicitly applies the same value in both presentations.
 * @cssprop [--lr-app-rail-item-color=var(--lr-color-text)] - Resting text/icon color.
 * @cssprop [--lr-app-rail-item-radius=var(--lr-radius)] - Corner radius of the row and icon-only tile.
 * @cssprop [--lr-app-rail-item-hover-bg=var(--lr-color-brand-quiet)] - Hover background.
 * @cssprop [--lr-app-rail-item-current-hover-bg] - Hover background of the current row; unset, hover mixes one tier past the current background.
 * @cssprop [--lr-app-rail-item-hover-color=var(--lr-color-brand)] - Hover text/icon color. On the current
 *   item `--lr-app-rail-item-current-color` wins.
 * @cssprop --lr-app-rail-item-active-bg - Pressed background; defaults to the brand-quiet
 *   active mix.
 * @cssprop [--lr-app-rail-item-active-color=var(--lr-color-brand-on-quiet)] - Pressed text/icon color, also
 *   on the current item.
 * @cssprop [--lr-app-rail-item-min-block-size=var(--lr-icon-button-size)] - `[part="base"]`'s row
 *   minimum height. Hovering fine-pointer devices without touch input may shrink a labeled row to
 *   24 CSS px. Other devices and auto-sized icon-only tiles keep the shared icon-button floor.
 * @cssprop [--lr-app-rail-item-padding=var(--lr-space-s)] - `[part="base"]`'s padding.
 * @cssprop --lr-app-rail-item-padding-inline-start - Inline-start padding of `[part="base"]`; unset, it follows
 *   `--lr-app-rail-item-padding`. Icon-only items keep no inline padding.
 * @cssprop --lr-app-rail-item-padding-inline-end - Inline-end padding of `[part="base"]`; unset, it follows
 *   `--lr-app-rail-item-padding`. Icon-only items keep no inline padding.
 * @cssprop [--lr-app-rail-item-gap=var(--lr-space-s)] - Gap between `[part="icon"]` and
 *   `[part="label"]`, and between the item's own control and its `[part="meta"]`/`[part="end"]`
 *   adornments.
 * @cssprop [--lr-app-rail-item-children-gap=var(--lr-app-rail-item-gap)] - Gap between the item's
 *   own row and its `[part="children"]` list, independent of the gap inside the row.
 * @cssprop [--lr-app-rail-item-toggle-size=var(--lr-icon-button-size)] - Inline and block size of
 *   `[part="toggle"]`'s square. Floored at the 24 CSS px minimum pointer target.
 * @cssprop [--lr-app-rail-item-meta-color=var(--lr-color-text-quiet)] - `[part="meta"]`'s text
 *   color; quiet by default so a count reads as secondary to the label beside it.
 * @cssprop [--lr-app-rail-item-meta-font-size=var(--lr-font-size-sm)] - `[part="meta"]`'s
 *   font size.
 * @cssprop [--lr-app-rail-item-icon-size=var(--lr-icon-button-size)] - `[part="icon"]`'s inline
 *   size. Not floor-clamped -- the icon is decorative, not itself a pointer target.
 * @cssprop [--lr-app-rail-item-icon-only-size] - When set, sizes `[part="base"]`'s icon-only
 *   square (`inline-size` and `block-size` alike) directly, independent of the row's own
 *   `--lr-app-rail-item-min-block-size`. Unset (the default), the square is still derived via
 *   `aspect-ratio: 1` against the row's block size with the shared icon-button floor.
 *   Explicit squares have a 24 CSS px minimum.
 * @cssprop [--lr-app-rail-item-font-size=inherit] - `[part="base"]`'s font size, set after the
 *   `font` shorthand so it alone can be retuned while family/weight/line-height stay inherited.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for the icon-only
 *   flyout tooltip's `fixed` default, read from computed style when it is (re)positioned. Set it
 *   once on `:root`, a theme, or one clipping ancestor to change every unset rail item beneath it;
 *   an unrecognized value falls back to `fixed`.
 * @cssprop [--lr-app-rail-item-indent=var(--lr-space-l)] - `[part="children"]`'s
 *   `padding-inline-start`. Applied once per nesting level -- a doubly-nested `children` list
 *   compounds two insets automatically, since each level's own `[part="children"]` applies the
 *   token again. Logical, so it mirrors under `dir="rtl"` with no separate rule.
 * @cssprop --lr-overlay-border - Shared floating-surface edge colour of the panel.
 * @cssprop --lr-overlay-radius - Shared floating-surface corner radius of the panel.
 * @cssprop --lr-overlay-surface - Shared floating-surface fill of the panel.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Shared anchored-surface elevation of
 *   the icon-only label flyout.
 * @status stable
 * @since 4.0.0
 */
export class LyraAppRailItem extends LyraElement<LyraAppRailItemEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    appRailItemToggle: LYRA_DEFAULT_appRailItemToggle,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze(['lr-activate']);
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-activate': Object.freeze(['item']),
  });

  static override styles = [LyraElement.styles, styles];
  static override get observedAttributes(): string[] {
    return [...super.observedAttributes, 'icon-only'];
  }

  /** Optional destination. Without `href`, the item renders as a button. */
  @property({ converter: declaredDefaultConverter('') }) href = '';

  /** Optional link target. Any target adds `noopener noreferrer` to the rendered `rel`. */
  @property({ converter: declaredDefaultConverter('') }) target = '';

  /** Link relationship tokens for the anchor; `opener` is dropped and a `target` always adds
   *  `noopener noreferrer`. */
  @property({ converter: optionalStringConverter }) rel?: string;

  /** Where the `children` disclosure sits in the row: `end` (the default) after `[part="end"]`,
   *  or `start` before `[part="base"]` -- the leading chevron of a folder tree. Logical, so `start`
   *  is the right edge under RTL. Either way the disclosure stays a sibling of the link or button,
   *  and it comes first in the focus order when placed at the start. An unrecognized value, or
   *  removing the attribute, normalizes to `end`.
   *  @default 'end' */
  @property({ attribute: 'toggle-placement', reflect: true, converter: ITEM_TOGGLE_PLACEMENT })
  togglePlacement: LyraAppRailItemTogglePlacement = 'end';

  /** Which element paints the hover, press and current fills. `base` (the default) paints only
   *  `[part="base"]`. `row` paints `[part="row"]` instead, so one continuous fill also covers
   *  `meta`, `end` and the disclosure; those keep their own activation and focus order, and the
   *  focus ring stays on the control that has focus. An unrecognized value, or removing the
   *  attribute, normalizes to `base`.
   *  @default 'base' */
  @property({ reflect: true, converter: ITEM_HIGHLIGHT }) highlight: LyraAppRailItemHighlight = 'base';

  /** Places the `meta` slot at the icon tile's top inline-end corner in icon-only mode.
   * In either mode, populated meta describes the native link or button. */
  @property({ type: Boolean, attribute: 'overlay-meta', reflect: true }) overlayMeta = false;

  /** Presents the icon above a one-line label, with the `meta` slot as a badge at the icon's corner
   *  that describes the native link or button. The `end` and `children` content and the disclosure
   *  are not shown. `<lr-bottom-nav>` sets this on its items. No effect while `icon-only`. */
  @property({ type: Boolean, reflect: true }) stacked = false;

  /** Prevents activation while retaining the item in the rail. The disclosure of an item with
   *  `children` is disabled too, so set `expanded` to show or hide its nested items. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Marks this as the destination for the current page/view. Reflects
   *  `aria-current="page"` on `[part="base"]` and drives the active visual
   *  treatment -- the rail has no built-in routing, so the consumer sets
   *  this per item (e.g. by comparing `href` against the current location). */
  @property({ type: Boolean, reflect: true }) current = false;

  /** Opt-in hover or keyboard-focus flyout (the focused control matches `:focus-visible` and no
   *  pointer press preceded it) showing this item's label text while `icon-only` (set externally by
   *  the parent `<lr-app-rail>` as the viewport narrows) hides it from view. No effect outside icon-only mode, since the label is already visible there.
   *  `false` (the default) shows no tooltip. */
  @property({ type: Boolean, reflect: true }) tooltip = false;

  /**
   * Shows the open label tooltip in the browser top layer wherever the native Popover API exists,
   * so it paints above every page layer whatever the stacking contexts around it. Use it inside a
   * fixed or sticky header, toolbar or rail with its own `z-index` that a sibling surface stacked
   * higher would otherwise cover: such an ancestor is only a stacking context, not a containing
   * block, so the automatic top-layer escape never applies, and no `z-index` on the tooltip can
   * lift it out of that ancestor's context. While set, the tooltip is placed with the `fixed`
   * strategy whatever `--lr-positioning-strategy` resolves to; no DOM node moves, so anchoring,
   * RTL placement, focus and Escape dismissal are unchanged. Stacking contexts
   * are deliberately not detected automatically. Without native Popover API support the tooltip
   * keeps its ordinary `z-index` stacking. Same contract as `<lr-popover>`'s `top-layer`. Changes
   * apply live while open. Also applied when the owning `<lr-app-rail>` sets `top-layer`.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Whether the last placement forced the top layer, so turning `topLayer` off demotes. */
  private placedTopLayer?: boolean;
  /** Whether the owning `<lr-app-rail>` has `top-layer` set; pushed by the rail so one attribute
   *  on the rail covers every item without writing to (and clobbering) an item's own value. */
  @state() private railTopLayer = false;
  /** The owning `<lr-app-rail>`'s `placement`, so icon-only tooltips open inward toward content. */
  @state() private railPlacement: 'start' | 'end' = 'start';

  /** Re-reads the owning rail's `top-layer`. Called by the rail when it changes and on connect.
   *  @internal */
  syncRailTopLayer(): void {
    const rail = this.closest(tag('app-rail')) as { topLayer?: boolean } | null;
    this.railTopLayer = rail?.topLayer === true;
  }

  /** Re-reads the owning rail's `placement`. Called by the rail when it changes and on connect.
   *  @internal */
  syncRailPlacement(): void {
    const rail = this.closest(tag('app-rail')) as { placement?: string } | null;
    this.railPlacement = rail?.placement === 'end' ? 'end' : 'start';
  }

  private get effectiveTopLayer(): boolean {
    return this.topLayer || this.railTopLayer;
  }

  /** Whether this item's `children` are shown. `false` by default -- a nested list expanding
   *  itself on first paint would be a surprising default. Mirrors
   *  `<lr-app-rail-group>`'s `collapsed` accessor: every write, including one that assigns the
   *  value already held, marks the veto guard so a synchronous `lr-toggle-request` listener
   *  resolving this itself is observed correctly (see {@link VetoWriteGuard}). */
  @property({ type: Boolean, reflect: true })
  get expanded(): boolean {
    return this._expanded;
  }
  set expanded(next: boolean) {
    const old = this._expanded;
    this._expanded = next;
    markVetoGuardWrite(this.toggleGuard);
    this.requestUpdate('expanded', old);
  }
  private _expanded = false;

  private readonly toggleGuard = new VetoWriteGuard();

  private tooltipHovered = false;
  private tooltipFocused = false;
  @state() private showTooltip = false;
  @state() private hasChildren = false;

  private dismissTooltip(): void {
    this.tooltipHovered = false;
    this.tooltipFocused = false;
    this.showTooltip = false;
  }
  /** `start`/`meta`/`end` wrapper presence. `:empty` cannot see slotted light-DOM content (the wrapper
   *  always holds a `<slot>` element), and a forwarded empty slot is not content. */
  private readonly slots = new SlotPresenceController(this);
  private stopPositioning?: () => void;
  private tooltipOverlay?: PassiveOverlayHandle;
  private readonly labelTextObserver = new AccessibleTextController(
    this, [''], () => this.requestUpdate(), [], false,
  );

  constructor() {
    super();
    new HostChildrenObserver(this, { subtree: true, attributeFilter: ['slot'], onChange: (records) => {
      if (!records.some(this.affectsOwnedChildren)) return;
      this.updateBrowserDerivedState(() => {
        this.syncHasChildren();
        this.syncOwnedChildren();
        this.requestUpdate();
      });
    } });
  }

  /** Whether a light-DOM mutation can change which items this one owns or what its `children` slot
   *  holds: a `slot` change, a change to this item's own child list, or an added or removed subtree
   *  carrying an item. A deep text or badge update inside a nested item is none of these. */
  private readonly affectsOwnedChildren = (record: MutationRecord): boolean =>
    record.type !== 'childList' || record.target === this || movesMatchingElement(record, tag('app-rail-item'));

  /** Focus to repair once icon-only hides the disclosure or the nested list that held it. */
  private iconOnlyFocusRepair?: ComposedFocusRepairSnapshot;
  private semanticFocusRepair?: ComposedFocusRepairSnapshot;
  private childrenFocusRepair?: ComposedFocusRepairSnapshot;
  /** The light-DOM node inside `[part="children"]` that last held focus. It outlives the node's
   *  removal, when the document has already dropped focus and the slot no longer holds the node. */
  private nestedFocus?: Element;
  private focusReturnTarget?: HTMLElement;

  /** Reads direct element children for `slot="children"` only in browser contexts, keeping SSR
   *  and hydrating first render free of direct `this.children` reads. */
  private syncHasChildren(): void {
    if (typeof Node === 'undefined') return;
    this.hasChildren = Array.from(this.children).some((el) => attributeOf(el, 'slot') === 'children');
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.syncRailTopLayer();
    this.syncRailPlacement();
    this.updateBrowserDerivedState(() => {
      this.syncHasChildren();
      this.syncOwnedChildren();
    });
  }

  /** Mirrors this item's own `icon-only` state onto every `<lr-app-rail-item>` it DIRECTLY owns
   *  through `children` -- exactly how `<lr-app-rail-group>`'s `syncOwnedItems()` forwards onto the
   *  items and nested groups it owns. One owner per node: ownership is resolved from the node's
   *  PARENT, never the node itself, so a grandchild's own next sync does not immediately undo a
   *  grandparent's write, and a nested item's own `attributeChangedCallback` cascades the same
   *  forwarding one level further down in turn. Gated on `isConnected` so a detached item stops
   *  claiming ownership of nodes appended to it afterwards. */
  private syncOwnedChildren(): void {
    if (!this.isConnected) return;
    const iconOnly = this.hasAttribute('icon-only');
    const itemTag = tag('app-rail-item');
    const owners = `${itemTag}, ${tag('app-rail-group')}`;
    const next = new Set<Element>();
    for (const node of this.querySelectorAll(itemTag)) {
      // A descendant always has a parent element. A nearer item or group owns its own contents.
      if (node.parentElement!.closest(owners) !== this) continue;
      next.add(node);
      claimIconOnly(node, this, iconOnly);
    }
    // A node that left this item keeps its new owner's value and otherwise loses the attribute.
    for (const node of this.managedChildren) {
      if (!next.has(node)) releaseIconOnly(node, this);
    }
    this.managedChildren = next;
  }

  /** The nested items the last `syncOwnedChildren()` marked. */
  private managedChildren = new Set<Element>();

  private releaseOwnedChildren(): void {
    for (const node of this.managedChildren) releaseIconOnly(node, this);
    this.managedChildren = new Set();
  }

  private onChildrenFocusIn = (event: FocusEvent): void => {
    this.nestedFocus = event.target as Element;
  };

  private onChildrenFocusOut = (event: FocusEvent): void => {
    const left = this.nestedFocus;
    if (event.relatedTarget !== null) {
      // A move within the nested list reports its new holder through focusin.
      this.nestedFocus = undefined;
      return;
    }
    // Focus went nowhere. Engines that blur on removal dispatch this while the node is still
    // attached, so let the removal settle: only a node that stayed lost focus by itself.
    queueMicrotask(() => {
      if (left && this.nestedFocus === left && this.contains(left)) this.nestedFocus = undefined;
    });
  };

  private onBaseClick = (event: MouseEvent): void => {
    if (this.disabled) return;
    if (safeLinkHref(this.href) && isModifiedLinkClick(event)) return;
    this.emit('lr-activate', { item: this });
  };

  /** Remembers where focus came from, so disabling the item can hand focus back there. */
  private onToggleFocus = (event: FocusEvent): void => {
    const related = event.relatedTarget;
    if (related && (related as Node).nodeType === 1 && !composedContains(this, related as Element) &&
      isComposedFocusAvailable(related as Element)) {
      this.focusReturnTarget = related as HTMLElement;
    }
  };

  private onToggleClick = (event: Event): void => {
    // The rail's own nav slot listener closes the mobile overlay on any click reaching it
    // (composed events cross the shadow boundary): toggling a disclosure is not navigation, so it
    // must never trigger that close, unlike activating the link itself.
    event.stopPropagation();
    if (this.disabled) return;
    const next = !this._expanded;
    requestThenCommit({
      requestDetail: { expanded: next },
      emitRequest: (detail, init: { cancelable: true }) =>
        this.emit('lr-toggle-request', detail, init),
      guard: this.toggleGuard,
      commit: () => {
        // A listener that disabled the item took the action back.
        if (this.disabled) return;
        this.expanded = next;
        this.emit('lr-toggle', { expanded: next });
      },
    });
  };

  // Only the default slot's own content counts toward the tooltip text and the disclosure's
  // interpolated {label}; every named slot (`start`, `meta`, `end`, `children`) stays out.
  private get labelText(): string {
    const nodes = Array.from(this.childNodes).filter(node =>
      node.nodeType === 3 || (node.nodeType === 1 && !attributeOf(node, 'slot')));
    return composedAccessibilityText(nodes, {
      ancestorBoundary: this,
      skipRootAncestorValidation: true,
      requireRendered: false,
    }).trim();
  }

  private get tooltipText(): string {
    return hostAriaLabel(this) ?? (this.labelText || '');
  }

  private onFocusShow = (event: Event): void => {
    if (
      this.tooltip
      && this.hasAttribute('icon-only')
      && (event.type !== 'focus' || isKeyboardFocusEvent(event))
    ) {
      if (event.type === 'focus') this.tooltipFocused = true;
      else this.tooltipHovered = true;
      this.showTooltip = true;
    }
    if (event.type !== 'focus') return;
    const related = (event as FocusEvent).relatedTarget;
    if (related && (related as Node).nodeType === 1 && isComposedFocusAvailable(related as Element)) {
      this.focusReturnTarget = related as HTMLElement;
    }
  };

  private onBlurHide = (event: Event): void => {
    if (event.type === 'blur') this.tooltipFocused = false;
    else this.tooltipHovered = false;
    this.showTooltip = this.tooltipFocused || this.tooltipHovered;
  };

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null
  ): void {
    super.attributeChangedCallback(name, oldValue, newValue);
    if (name !== 'icon-only' || oldValue === newValue) return;
    if (newValue === null) this.dismissTooltip();
    else {
      const active = activeFocusFromHost(this);
      const toggle = this.renderRoot?.querySelector('[part="toggle"]');
      const hidden = active === toggle ||
        Array.from(this.children).some(child => attributeOf(child, 'slot') === 'children' && composedContains(child, active));
      this.iconOnlyFocusRepair = hidden
        ? captureComposedFocusRepair(this, () => this.renderRoot?.querySelector<HTMLElement>('[part="base"]') ?? null) ?? undefined
        : undefined;
    }
    this.syncOwnedChildren();
    this.requestUpdate();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated) {
      this.seedFirstRenderState(() => {
        this.syncHasChildren();
        this.requestUpdate();
      });
    }
    if (changed.has('tooltip') && !this.tooltip) this.dismissTooltip();
    const children = this.renderRoot?.querySelector('[part="children"]');
    if (changed.has('expanded') && !this._expanded && children) {
      repairComposedFocus(children, () => [
        this.renderRoot.querySelector<HTMLElement>('[part="toggle"]'),
        this.renderRoot.querySelector<HTMLElement>('[part="base"]'),
        this.focusFallback(),
      ]);
    }
    if (changed.has('href') || changed.has('disabled')) {
      const previous = this.renderRoot?.querySelector<HTMLElement>('[part="base"]') ?? null;
      const nextIsLink = Boolean(safeLinkHref(this.href)) && !this.disabled;
      const ownerReplaced = previous !== null && (previous.localName === 'a') !== nextIsLink;
      // A focused button that only gains `disabled` keeps its element but can no longer hold
      // focus, so it needs the same repair as a replaced control.
      const disabledInPlace = changed.has('disabled') && this.disabled;
      const focused = shadowFocusTarget(this);
      const focusLost = ((ownerReplaced || disabledInPlace) && focused === previous) ||
        // The disclosure is disabled with its item.
        (disabledInPlace && focused !== null && focused === this.renderRoot?.querySelector('[part="toggle"]'));
      this.semanticFocusRepair = focusLost
        ? captureComposedFocusRepair(this, this.focusFallback() ?? previous) ?? undefined
        : undefined;
      // The flyout's hover and focus tracking belonged to the control being replaced, whose
      // pointer leave and blur never arrive once it is gone, and a disabled button receives no
      // pointer leave either. The replacement's own hover or keyboard focus shows it again.
      if (ownerReplaced || (changed.has('disabled') && this.disabled)) this.dismissTooltip();
    }
    // Removing every `children` item unmounts the disclosure and the nested list; focus held by
    // either moves to the item's own control instead of falling to the document body.
    const disclosure = this.renderRoot?.querySelector<HTMLElement>('[part="toggle"]') ?? null;
    if (disclosure && !this.hasChildren) {
      const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
      const nested = this.nestedFocus;
      this.nestedFocus = undefined;
      if (shadowFocusTarget(this) === disclosure) {
        this.childrenFocusRepair = captureComposedFocusRepair(this, base) ?? undefined;
      } else if (base && nested && !this.contains(nested)) {
        this.childrenFocusRepair = {
          activeElement: nested, candidate: base, document: this.ownerDocument, owner: this,
        };
      }
    } else if (this.nestedFocus && !this.contains(this.nestedFocus)) {
      // Its siblings keep the list, so a later, unrelated emptying must not claim this old loss.
      this.nestedFocus = undefined;
    }
    // The tooltip and the disclosure's accessible name both interpolate the label text.
    this.labelTextObserver.setEnabled(this.showTooltip || this.hasChildren);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const iconOnlyRepair = this.iconOnlyFocusRepair;
    this.iconOnlyFocusRepair = undefined;
    if (iconOnlyRepair) {
      this.scheduleAfterUpdate(() => {
        const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
        if (!base || composedContains(base, activeFocusFromHost(this))) return;
        // A focus move made elsewhere after icon-only applied wins over this repair.
        applyComposedFocusRepair(iconOnlyRepair, base);
      }, 'app-rail-item-icon-only-focus');
    }
    const childrenRepair = this.childrenFocusRepair;
    this.childrenFocusRepair = undefined;
    if (childrenRepair) {
      this.scheduleAfterUpdate(() => {
        const base = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
        const target = base && isComposedFocusAvailable(base) ? base : this.focusFallback();
        applyComposedFocusRepair(childrenRepair, target);
      }, 'app-rail-item-children-focus');
    }
    const focusRepair = this.semanticFocusRepair;
    this.semanticFocusRepair = undefined;
    if (focusRepair) {
      this.scheduleAfterUpdate(() => {
        const replacement = this.renderRoot.querySelector<HTMLAnchorElement | HTMLButtonElement>(
          '[part="base"]',
        );
        const target = replacement && isComposedFocusAvailable(replacement)
          ? replacement
          : this.focusFallback();
        applyComposedFocusRepair(focusRepair, target);
      }, 'app-rail-item-owner-focus');
    }
    const popup = this.renderRoot.querySelector(
      '[part="tooltip"]'
    ) as HTMLElement | null;
    if (!popup) {
      this.stopTooltipPlacement();
      this.tooltipOverlay?.deactivate({ restoreFocus: false });
      this.tooltipOverlay = undefined;
      return;
    }
    if (!this.tooltipOverlay?.isActive()) {
      this.tooltipOverlay = activatePassiveOverlay({
        host: this,
        panel: () => this.renderRoot.querySelector<HTMLElement>('[part="tooltip"]'),
        onEscape: () => {
          this.dismissTooltip();
        },
      });
    }
    const anchor = this.renderRoot.querySelector<HTMLElement>('[part="base"]');
    // Reading the direction subscribes this item to inherited direction changes, so an ancestor
    // `dir` flip while the flyout is open re-renders and re-places it on the new trailing side.
    const direction = this.effectiveDirection;
    if (
      changed.has('showTooltip') ||
      changed.has('topLayer') ||
      changed.has('railTopLayer') ||
      changed.has('railPlacement') ||
      !this.stopPositioning ||
      anchor !== this.tooltipAnchor ||
      direction !== this.tooltipDirection
    ) {
      this.stopPositioning?.();
      this.stopPositioning = undefined;
      this.tooltipAnchor = anchor;
      this.tooltipDirection = direction;
      if (!anchor) return;
      // Resolve physical Floating UI placement through the shared RTL helper so the flyout opens
      // inward toward content for both start- and end-placed rails in LTR and RTL.
      const topLayer = this.effectiveTopLayer;
      this.placedTopLayer = syncTopLayerRelease(popup, this.placedTopLayer, topLayer);
      this.stopPositioning = place(anchor, popup, {
        placement: rtlAwarePlacement(this.railPlacement === 'end' ? 'left' : 'right', this),
        ...topLayerPlacement(
          topLayer,
          resolveEffectivePositioningStrategy(this, undefined, 'fixed'),
        ),
      }, () => this.dismissTooltip());
    }
  }

  private tooltipAnchor?: HTMLElement | null;
  private tooltipDirection?: 'ltr' | 'rtl';

  /** Stops placing a flyout that is gone; the next one starts unpromoted and re-reads its anchor. */
  private stopTooltipPlacement(): void {
    this.stopPositioning?.();
    this.stopPositioning = undefined;
    this.placedTopLayer = undefined;
    this.tooltipAnchor = undefined;
    this.tooltipDirection = undefined;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // Reconnecting claims the nested items again; one moved out meanwhile must not stay icon-only.
    this.releaseOwnedChildren();
    this.nestedFocus = undefined;
    this.semanticFocusRepair = undefined;
    this.childrenFocusRepair = undefined;
    this.iconOnlyFocusRepair = undefined;
    this.focusReturnTarget = undefined;
    this.stopTooltipPlacement();
    this.tooltipOverlay?.deactivate({ restoreFocus: false });
    this.tooltipOverlay = undefined;
    this.dismissTooltip();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.labelTextObserver.adopted();
  }

  private focusFallback(): HTMLElement | null {
    if (this.focusReturnTarget && isComposedFocusAvailable(this.focusReturnTarget)) {
      return this.focusReturnTarget;
    }
    const rail = this.closest(tag('app-rail'));
    const owner = rail?.shadowRoot?.querySelector<HTMLElement>('[part~="base"], [part~="panel"]') ?? null;
    return owner && isComposedFocusAvailable(owner) ? owner : null;
  }

  /** Moves focus to the internal link or button. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.renderRoot?.querySelector<HTMLElement>('a[part~="base"], button[part~="base"]')?.focus(options);
  }

  /** Removes focus from the internal link or button. */
  override blur(): void {
    this.renderRoot?.querySelector<HTMLElement>('[part~="base"]')?.blur();
  }

  /** Activates the internal link or button. Disabled items remain inert. */
  override click(): void {
    if (this.disabled || deferClick(this)) return;
    this.renderRoot
      ?.querySelector<HTMLAnchorElement | HTMLButtonElement>('[part~="base"]')
      ?.click();
  }

  override render(): TemplateResult {
    const label = hostAriaLabel(this);
    const href = safeLinkHref(this.href);
    const hasMeta = this.slots.has('meta');
    const desiredMetaDescription = (this.overlayMeta || this.stacked) && hasMeta ? 'meta-description' : nothing;
    // An ancestor such as `<lr-bottom-nav>` can upgrade before this item and set `stacked` prior
    // to hydration; keep the first hydrating render aligned with the server shadow root's `[part="meta"]`
    // id, then let the post-hydration seed apply the upgraded `aria-describedby` relationship.
    const metaDescription = this.hydratingRender
      ? (this.shadowRoot?.querySelector('[part="meta"]')?.getAttribute('id') === 'meta-description'
        ? 'meta-description'
        : nothing)
      : desiredMetaDescription;
    const content = html`
      ${this.current ? html`<span part="current-indicator" aria-hidden="true"></span>` : nothing}
      ${renderInertPresentation(
        html`<slot name="start"></slot>`,
        { part: 'icon', hidden: !this.slots.has('start') },
      )}
      <span part="label"><slot></slot></span>
    `;
    const tooltip = this.showTooltip && this.tooltip && this.hasAttribute('icon-only')
      ? html`<span part="tooltip" role="tooltip" aria-hidden="true">${this.tooltipText}</span>`
      : nothing;
    // Siblings of the activation target, never children of it: a control slotted here keeps its
    // own click/keyboard activation and focus order, and its text never joins the item's own
    // accessible name. Mirrors <lr-details>'s header-actions placement beside its native summary.
    const adornments = html`<span part="meta" id=${metaDescription} ?hidden=${!hasMeta}
        ><slot name="meta"></slot></span
      ><span part="end" ?hidden=${!this.slots.has('end')}
        ><slot name="end"></slot></span
      >`;
    const hasChildren = this.hasChildren;
    const renderChildrenSlot = this.renderSlotPresence(hasChildren);
    // A sibling of [part="base"], never nested inside it -- the link keeps navigating on its own
    // and this keeps toggling on its own (see the class doc). Omitted entirely, not merely
    // hidden, while nothing is slotted into `children`, so an item with no nested items renders
    // no disclosure at all.
    const toggle = hasChildren
      ? html`<button
          part="toggle"
          type="button"
          aria-expanded=${this._expanded ? 'true' : 'false'}
          aria-controls="children"
          aria-label=${this.localize('appRailItemToggle', undefined, { label: this.tooltipText })}
          ?disabled=${this.disabled}
          @focus=${this.onToggleFocus}
          @click=${this.onToggleClick}
        ><span part="toggle-icon" aria-hidden="true">${chevronIcon()}</span></button>`
      : nothing;
    // Keep `<slot name="children">` present during SSR and hydrating first render so pre-expanded
    // nested items project cleanly without JS, then unmount the wrapper after hydration when empty.
    const childrenList = renderChildrenSlot
      ? html`<span part="children" id="children" ?hidden=${!this._expanded}
          @focusin=${this.onChildrenFocusIn} @focusout=${this.onChildrenFocusOut}
          ><slot name="children"></slot
        ></span>`
      : nothing;
    const toggleAtStart = this.togglePlacement === 'start';
    const toggleStart = toggleAtStart ? toggle : nothing;
    const toggleEnd = toggleAtStart ? nothing : toggle;
    const row = href && !this.disabled
      ? html`${toggleStart}<a
            part="base"
            href=${href}
            target=${this.target || nothing}
            rel=${resolveGuardedRel(this.rel, this.target) ?? nothing}
            aria-label=${label ?? nothing}
            aria-describedby=${metaDescription}
            aria-disabled="false"
            aria-current=${this.current ? 'page' : 'false'}
            @click=${this.onBaseClick}
            @mouseenter=${this.onFocusShow}
            @mouseleave=${this.onBlurHide}
            @focus=${this.onFocusShow}
            @blur=${this.onBlurHide}
          >${content}</a>${adornments}${toggleEnd}${tooltip}`
      : html`${toggleStart}<button
            part="base"
            type="button"
            ?disabled=${this.disabled}
            aria-disabled=${this.disabled ? 'true' : 'false'}
            aria-label=${label ?? nothing}
            aria-describedby=${metaDescription}
            aria-current=${this.current ? 'page' : 'false'}
            @click=${this.onBaseClick}
            @mouseenter=${this.onFocusShow}
            @mouseleave=${this.onBlurHide}
            @focus=${this.onFocusShow}
            @blur=${this.onBlurHide}
          >${content}</button>${adornments}${toggleEnd}${tooltip}`;
    // :host lays out as a column of [row, children-list] so `[part="children"]` stacks BELOW the
    // row instead of squeezing into it.
    return html`<div class="row" part="row">${row}</div>${childrenList}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-app-rail-item': LyraAppRailItem;
  }
}
