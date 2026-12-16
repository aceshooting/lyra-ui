import { AnchoredDisclosureController } from '../../../internal/anchored-disclosure-controller.js';
import { findDeclarativeAction, isDeclarativeActionInert } from '../../../internal/declarative-overlay-action.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import {
  html,
  nothing,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { property, query, state } from 'lit/decorators.js';
import type { Placement } from '@floating-ui/dom';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';
import {
  acquireAriaOwnership,
  type AriaOwnershipLease,
} from '../../../internal/aria-ownership.js';
import { closeIcon } from '../../../internal/icons.js';
import { tag } from '../../../internal/prefix.js';
import type {
  PlaceStrategy,
  PlaceSync,
  VirtualAnchor,
} from '../../../internal/positioner.js';
import { PositioningStrategyState, positioningStrategyConverter, resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import {
  deferredPlaceReady,
  syncTopLayerRelease,
  topLayerPlacement,
  waitForDeferredPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { OwnerAnimationFrameWaiter } from '../../../internal/owner-animation-frame.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { virtualAnchorFromRect } from '../../../internal/positioner-geometry.js';
import { finiteDuration, finiteNumber } from '../../../internal/numbers.js';
import { captureFocusContinuity, deepActiveElementIn } from '../../../internal/active-element.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import {
  declaredDefaultConverter,
  literalSetConverter,
  omittedEmptyStringConverter,
  blankNumberConverter,
} from '../../../internal/converters.js';
import {
  activateNonmodalOverlay,
  composedContains,
  type NonmodalOverlayActivationOptions,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { resolveFocusReturnTarget, type FocusReturnTarget } from '../../../internal/deferred-focus-return.js';
import { isComposedFocusAvailable } from '../../../internal/focus-navigation.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { animateRegistered } from '../../../internal/registered-animation.js';
import { applyOverlayArrow, type LyraArrowPlacement } from './overlay-arrow.js';
import {
  liveVirtualElement,
  normalizeVirtualRect,
  OverlayAnchorIdentity,
  OverlayDelayTimer,
  resolveOverlayAnchor,
  resolveOverlayAccessibleTrigger,
  resolveOverlayInteractionTrigger,
  type OverlayVirtualRect,
} from '../../../internal/overlay-shared.js';
import { styles } from './overlay.styles.js';
import { glassPopoverStyles } from './popover-glass.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_close, LYRA_DEFAULT_menuLabel, LYRA_DEFAULT_popover } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Default anchor-offset distance (px), passed to Floating UI's `offset()` middleware. */
const DEFAULT_DISTANCE = 8;

// WAI-ARIA 1.2 aria-expanded roles, including inherited support. A semantic role alone does not
// make an image, heading or text field a disclosure control.
const EXPANDABLE_TRIGGER_ROLES = new Set([
  'application', 'button', 'checkbox', 'combobox', 'gridcell', 'link', 'listbox', 'menuitem',
  'row', 'rowheader', 'tab', 'treeitem', 'columnheader', 'menuitemcheckbox', 'menuitemradio', 'switch',
]);

function supportsTriggerExpansion(element: HTMLElement): boolean {
  const role = element.getAttribute('role')?.trim().split(/\s+/)[0];
  if (role) return EXPANDABLE_TRIGGER_ROLES.has(role);
  if (element.matches('button, a[href], select, summary')) return true;
  return element.localName === 'input' && ['button', 'submit', 'reset', 'image', 'checkbox']
    .includes((element as HTMLInputElement).type);
}

/** Detached or partial DOM nodes can throw on `matches(':hover')` in some engines. */
function isHovered(element: Element | null | undefined): boolean {
  if (!element) return false;
  try {
    return element.matches(':hover');
  } catch {
    return false;
  }
}

/** Monotonic connection order makes initial same-root ownership deterministic even when several
 * server-rendered popovers release their hydration guards in different tasks. */
let popoverConnectionSequence = 0;
const groupedPopovers = new WeakMap<Document, Set<LyraPopover>>();

/**
 * Semantic role a popover's positioned surface takes on.
 *
 * `'none'` is the escape hatch for the WAI-ARIA **disclosure navigation** pattern: a list of links
 * is not an application action menu (`'menu'` announces "menu, menu item" and expects `menuitem`
 * children) and is not an interruptive surface (`'dialog'`). Under `'none'` the popover contributes
 * positioning, light dismiss, and the `aria-expanded`/`aria-controls` wiring the disclosure pattern
 * requires, while the author's own `<nav>`/`<ul>` inside owns the semantics and the accessible
 * name. No `role` and no generated `aria-label` are emitted, and the trigger carries no
 * `aria-haspopup` -- a disclosure button does not own a popup, and `aria-haspopup="none"` is an
 * invalid attribute value that axe flags as a critical violation.
 */
export type LyraPopupRole = 'dialog' | 'menu' | 'none';

const POPUP_ROLE = literalSetConverter<LyraPopupRole>(
  ['dialog', 'menu', 'none'],
  'dialog',
);

/**
 * One keyword of the space-separated `trigger` list -- the same vocabulary, spelled the same way,
 * that `<lr-tooltip>`'s `trigger` accepts, so `trigger="hover focus"` means one thing everywhere in
 * this library.
 *
 * `'click'` is the shipped behaviour and stays the default. `'hover'` and `'focus'` are the two
 * transient modes: they open after `showDelay`, close after `hideDelay` once the interaction ends,
 * never move focus into a surface they opened themselves, and can be *pinned* open by a click on
 * the trigger (a second click releases the pin and closes). `'focus'` means keyboard focus: the
 * focused element must match `:focus-visible` and the last input must not have been a pointer
 * press, so pointer, touch and scripted focus that follows them do not open it; use `show()` for
 * scripted reveals. A click that opens a closed transient surface pins it and moves focus like
 * click mode (`[autofocus]`, menu focus); a click on an already-open one only pins it. This
 * narrows `wa-popover`/`wa-dropdown`/`sl-dropdown` focus activation deliberately, following the
 * WAI-ARIA tooltip pattern. `'manual'` refuses every interaction and leaves the surface entirely
 * to `show()`/`hide()`/`open`, and wins over any keyword beside it.
 *
 * `'hover-card'` (popover only) is a supplementary preview: it opens like `hover focus` (pointer
 * rest after `showDelay`, or keyboard focus), but a click on the owner never pins it -- the click
 * passes through to the owner and dismisses the preview -- and the owner receives no generated
 * `aria-haspopup`/`aria-expanded`/`aria-controls`. It wins over every keyword beside it except
 * `'manual'`. `<lr-dropdown>` treats it as `hover focus` and keeps its menu ARIA.
 */
export type LyraPopoverTrigger = 'click' | 'hover' | 'focus' | 'manual' | 'hover-card';

const POPOVER_TRIGGER_KEYWORDS: readonly LyraPopoverTrigger[] = [
  'click',
  'hover',
  'focus',
  'manual',
  'hover-card',
];

/**
 * Canonicalizes an authored `trigger` list: keywords are lowercased, unrecognized tokens are
 * dropped, duplicates collapse, and author order is preserved.
 *
 * A list that keeps no recognized keyword resolves to `'click'` rather than to nothing, which is
 * where this deliberately parts company with `<lr-tooltip>`'s identical parse. A tooltip that a
 * typo turned inert loses a hint; a popover is frequently the only way to reach real content, so
 * a typo must not be able to strand it behind `show()`.
 */
function normalizeTriggerList(next: unknown): string {
  const keywords: LyraPopoverTrigger[] = [];
  for (const token of String(next ?? '').toLowerCase().split(/\s+/)) {
    const keyword = token as LyraPopoverTrigger;
    if (POPOVER_TRIGGER_KEYWORDS.includes(keyword) && !keywords.includes(keyword)) keywords.push(keyword);
  }
  return keywords.length > 0 ? keywords.join(' ') : 'click';
}

/** Both interaction delays default to zero, so adopting a transient trigger never also changes
 *  how promptly a click-driven popover has always responded. */
const DEFAULT_TRIGGER_DELAY = 0;


export type { LyraArrowPlacement, OverlayVirtualRect, PlaceStrategy };

/** What `virtualElement` positions against: any object whose `getBoundingClientRect()` returns
 *  the rectangle to anchor to, with an optional `contextElement` supplying scroll, scale and
 *  direction context. */
export type LyraPopoverVirtualElement = VirtualAnchor;

export interface LyraPopoverEventMap {
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
}

/**
 * `<lr-popover>` — a light-dismiss floating surface, click-triggered by default.
 *
 * `trigger` selects which interaction opens it: `click` (the shipped default), `hover`, `focus`,
 * or `manual`. The two transient modes open after `showDelay`, close after `hideDelay` once the
 * interaction ends, deliberately never move focus into a surface they opened themselves, and keep
 * it open while focus rests anywhere inside it. `focus` means keyboard focus: the focused element
 * must match `:focus-visible` and the last input must not have been a pointer press; pointer,
 * touch and scripted focus that follows them do not open it (use `show()` for scripted reveals),
 * a deliberate narrowing of `wa-popover`/`wa-dropdown`/`sl-dropdown`. A click on the trigger while
 * a transient surface is open *pins* it -- the pointer may then leave without closing it -- and
 * the next click releases the pin. A click that opens a closed transient surface pins it and moves
 * focus like click mode; a click on an already-open one only pins it. Set
 * `hover-bridge` to have the positioner clip an invisible quad across the `distance` gap so a
 * pointer travelling from the trigger to the popup never leaves both at once.
 *
 * `trigger="hover-card"` makes the surface a supplementary preview (the hover-card or link-preview
 * pattern): it opens on pointer rest or keyboard focus, stays open while the pointer is over the
 * owner or the popup, never pins on click (a click on the owner passes through and dismisses it)
 * and adds no disclosure ARIA to the owner. Its content should also be reachable elsewhere.
 * Assign `forElement` to point one popover at any element, such as the hovered row of a list,
 * without giving it an id; re-pointing it at an element the pointer is already over starts the
 * `showDelay` timer, and an open card moves to the new owner without closing.
 *
 * Interaction/ARIA ownership is resolved separately from positioning. A slotted trigger wins and
 * receives the click listener; without one, a connected `forElement`, then a live HTML element
 * resolved by `for`, owns interaction.
 * Only its semantic composed focus target receives `aria-haspopup`, `aria-expanded`, and
 * `aria-controls`, and becomes the focus-return target. Generic wrapper hosts receive no generated
 * trigger ARIA. Native controls and authored roles supporting expansion retain their own state. A
 * direct `.anchor` is positioning-only. `showAt()`'s virtual anchor wins positioning and
 * deliberately has no DOM interaction/ARIA owner while active.
 * The component supplies the real shadow popup to the shared relationship controller. Current
 * browsers expose its nearest public shadow host to a light-DOM trigger, keeping the relationship
 * resolvable without pretending a private idref crosses the boundary.
 * Live `popupRole`, host-id, target-id, and target-identity changes keep those relationships
 * synchronized. Losing the sole live positioning anchor force-closes the surface; if a slotted or
 * `for` fallback remains, the popover repositions to it and stays open. A deliberate `showAt()`
 * virtual anchor remains open independently of DOM-anchor removal. The optional DOM
 * `interactionBoundary` includes a collection in light-dismiss containment without changing
 * interaction/ARIA ownership or automatic DOM-anchor tracking.
 *
 * Lifecycle: `show()` emits `lr-show` (cancelable) and then `lr-after-show` once the popup's
 * transition has finished; `hide()` emits `lr-hide` (cancelable) then `lr-after-hide`. Assigning
 * `open` runs the same sequence, so the property, the reflected attribute and the two methods can
 * never disagree. Markup that renders open from the start emits nothing.
 * Motion resolves through `popover.show`/`popover.hide` in the public animation registry.
 *
 * Positioning resolves `showAt()` virtual anchor, `.virtualElement`, direct `.anchor`, a connected
 * `forElement`, `for`, then the interaction owner, in that order. Thus `anchor` can position
 * against an element that never receives click or ARIA state, while `for` owns both positioning
 * and interaction only when no trigger is slotted.
 * `virtualElement` positions against a virtual element -- an object with `getBoundingClientRect()`
 * and an optional `contextElement` -- ahead of `anchor`, and persists until replaced, unlike a
 * one-shot `showAt()`.
 * Activating an enabled, non-inert light-DOM descendant with `data-popover="close"` requests this
 * closest owning popover to close. Nested popovers consume their own close actions.
 *
 * Open popovers, dropdowns and tooltips reposition when their effective host or inherited text direction changes, preserving open state and lifecycle events.
 *
 * @customElement lr-popover
 * @slot trigger - The highest-priority interaction/ARIA owner; toggles the popover even when
 *   positioning uses `anchor` or `for`.
 * @slot - Popover content. An enabled, non-inert descendant with `data-popover="close"` closes its
 *   nearest owning popover when activated.
 * @event lr-show - The popover is about to open. Cancelable — `preventDefault()` keeps it closed.
 * @event lr-after-show - The popover is open and its transition has finished.
 * @event lr-hide - The popover is about to close, for every dismissal path (Escape, light
 *   dismiss, `hide()`, `open = false`). Cancelable — `preventDefault()` keeps it open.
 * @event lr-after-hide - The popover is closed and its transition has finished.
 * @method show - `show(options?: { returnFocusTo?: FocusReturnTarget | null }): Promise<void>` —
 *   programmatically open and resolve after `lr-after-show`. `options.returnFocusTo` sets where
 *   Escape, light dismiss and `hide()` return focus for this opening only, without writing ARIA on
 *   that element; it wins over the `returnFocusTo` property and is cleared on close.
 * @method hide - `hide(options?: { focusTrigger?: boolean }): Promise<void>` — programmatically
 *   close and resolve after `lr-after-hide`. Focus returns to an explicit `returnFocusTo`, else the
 *   slotted/`for` interaction owner, matching Escape, light dismiss, and `el.open = false`; pass
 *   `focusTrigger: false` to preserve the current focus instead.
 * @csspart trigger - The trigger wrapper.
 * @csspart hover-bridge - The invisible quad bridging the trigger and the popup, rendered only
 *   while a `hover` popover with `hover-bridge` set is open.
 * @csspart popup - The positioned popup; also carries `dialog` and `popup__popup` aliases.
 * @csspart dialog - Mapped alias on the positioned popup.
 * @csspart popup__popup - Exported popup alias on the positioned popup.
 * @csspart close-button - The localized close action when `closable` is set.
 * @csspart content - The content wrapper; also carries the `body` alias.
 * @csspart body - Mapped alias on the content wrapper.
 * @csspart arrow - The arrow element, rendered unless `without-arrow` is set. Its part name also
 *   carries the resolved side (`arrow-top`, `arrow-bottom`, `arrow-left`, `arrow-right`), so
 *   `::part(arrow arrow-top)` can style one side — state after `::part()` never matches.
 * @csspart popup__arrow - Exported mapped alias on the arrow.
 * @cssprop [--max-width=var(--lr-overlay-max-inline-size,var(--lr-size-20rem))] - Maximum inline
 * size of the popup.
 * @cssprop --lr-overlay-max-inline-size - Retained Lyra fallback for `--max-width`.
 * @cssprop [--lr-overlay-inline-size=auto] - Assertive inline size of the popup. Left at `auto` the
 *   popup shrink-wraps to its content. With it set and no maximum given, the maximum falls back to
 *   this width instead of `20rem`; the available viewport space is always a hard limit.
 * @cssprop [--lr-overlay-min-inline-size=0px] - Minimum inline size of the popup, capped by the
 *   available viewport space.
 * @cssprop --lr-overlay-content-max-block-size - Caps the scrollable content box in both arrow modes.
 *   The close button, when present, stays outside the scrolling content.
 * @cssprop [--lr-overlay-content-padding=var(--lr-space-m)] - Padding of the `content` part.
 * @cssprop [--arrow-size=var(--lr-overlay-arrow-size,var(--lr-size-0-375rem))] - Half-width of the
 * arrow square.
 * @cssprop --lr-overlay-arrow-size - Retained Lyra fallback for `--arrow-size`.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 *   read by the popup and by its arrow. One declaration on any ancestor retints every overlay in
 *   that subtree without touching the page, card and control surfaces behind them.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge
 *   colour, on the popup and on the arrow's two outward-facing edges.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius. The
 *   arrow is deliberately excluded: its corners are already cut by its clip path.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of an anchored,
 *   positioner-placed overlay. A separate tier from `--lr-overlay-shadow-modal`, so raising popups
 *   never raises dialogs.
 * @cssprop [--show-duration=var(--lr-duration-fast)] - Opening transition duration.
 * @cssprop [--hide-duration=var(--lr-duration-fast)] - Closing transition duration.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for
 *   {@link positioningStrategy}, read from computed style when the popup is (re)positioned. Set it
 *   once on `:root`, a theme, or one clipping ancestor to change every unset overlay beneath it
 *   without authoring `positioning-strategy`/`hoist` on each instance; an explicit value on the
 *   instance always wins over it. Inside `lr-virtual-list` rows and `lr-flow-canvas` nodes an
 *   unset value resolves `fixed`.
 * @cssstate open - Present while the popover is open.
 * @status stable
 * @since 4.0.0
 */
export class LyraPopover<Events extends LyraPopoverEventMap = LyraPopoverEventMap> extends LyraElement<Events> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    close: LYRA_DEFAULT_close,
    menuLabel: LYRA_DEFAULT_menuLabel,
    popover: LYRA_DEFAULT_popover,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  constructor() {
    super();
    new GlassScrollLayer(this, '[part~="popup"]');
  }
  static override styles = [LyraElement.styles, styles, glassPopoverStyles];
  /** Shows a localized close action above the content. */
  @property({ type: Boolean, reflect: true }) closable = false;

  private _group = '';
  private groupMembers?: Set<LyraPopover>;
  /** Named document-wide dismissal group shared by popovers and dropdowns. An empty name uses
   * the component's ordinary peer behavior. Changing the name applies to subsequent openings.
   * @default ''
   */
  @property({ reflect: true })
  get group(): string { return this._group; }
  set group(value: string) {
    this._group = typeof value === 'string' ? value.trim() : '';
    this.syncGroupMembership();
  }

  private syncGroupMembership(): void {
    this.groupMembers?.delete(this);
    this.groupMembers = undefined;
    if (!this.isConnected || !this._open || !this._group) return;
    let members = groupedPopovers.get(this.ownerDocument);
    if (!members) {
      members = new Set();
      groupedPopovers.set(this.ownerDocument, members);
    }
    members.add(this);
    this.groupMembers = members;
  }

  private _open = false;
  private openingFocus?: () => boolean;
  /** Whether the popover is open. Assigning it runs the full `lr-show`/`lr-hide` lifecycle.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next) && this.canOpen;
    if (normalized === this._open) return;
    // Before the first render this is initial markup state, not a transition.
    if (!this.hasUpdated) {
      this.setOpen(normalized);
      // A consumer can append a closed element and assign `open` in the same task, after
      // connectedCallback's first reconciliation saw no work. Re-run through the same hydration
      // guard so that construction order still decides ownership without changing a server first
      // render.
      if (this.isConnected && this.connectionSequence > 0) {
        this.updateBrowserDerivedState(() => this.reconcileInitialPopoverPeers());
      }
      return;
    }
    if (normalized) void this.show();
    else void this.hide();
  }
  /** Preferred side and alignment of the popup relative to its anchor; flips when space is short and mirrors under RTL. Defaults to `top`. */
  @property({ reflect: true, converter: declaredDefaultConverter('top') })
  placement: Placement = 'top';
  private readonly strategy = new PositioningStrategyState(this, this.defaultPositioningStrategy);
  /**
   * CSS positioning scheme the popup is laid out with -- the one property `<lr-popover>`,
   * `<lr-dropdown>` and `<lr-select>` all spell the same way. `fixed` normally positions against
   * the viewport, so it escapes most clipping ancestors; it also escapes transformed, filtered or
   * contained ancestors by promoting the popup into the browser top layer where the native Popover
   * API exists (otherwise, as before, such an ancestor contains and clips it). `absolute`
   * positions against the popup's containing block and scrolls with it. Each component keeps its own mirrored default, so
   * setting nothing on the instance and on every ancestor never changes what it already rendered;
   * an unsupported authored value resolves to that same default. Changes apply live while open.
   * This property reports only the instance's own authored value (or the mirrored default); the
   * popup is actually placed with the `--lr-positioning-strategy` cascading custom property
   * honored ahead of that default when the instance itself sets nothing -- see that `@cssprop`.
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
    const previous = this.strategy.value;
    this.strategy.set(next);
    if (previous !== this.strategy.value) this.onPositioningStrategyChanged(previous, this.strategy.value);
  }

  /** Mapped subclasses that also publish the retained `hoist` boolean alias keep the two spellings
   *  reflecting together from here; the generic popover has no such alias and does nothing. */
  protected onPositioningStrategyChanged(
    _previous: PlaceStrategy,
    _next: PlaceStrategy,
  ): void {}
  /**
   * Shows the open popup in the browser top layer wherever the native Popover API exists, so it
   * paints above every page layer whatever the stacking contexts around it. Use it for a popover
   * inside a fixed or sticky header, toolbar or rail with its own `z-index` that a sibling surface
   * stacked higher would otherwise cover: such an ancestor is only a stacking context, not a
   * containing block, so the automatic top-layer escape of `fixed` never applies, and no `z-index`
   * on the popup can lift it out of that ancestor's context. While set, the popup is placed with
   * the `fixed` strategy whatever `positioning-strategy` resolves to; no DOM node moves, so
   * anchoring, the arrow, RTL placement, focus, Escape, light dismiss and the show/hide transition
   * are unchanged. The popup stays promoted through its hide transition and leaves the top layer
   * once it settles closed. Stacking contexts are deliberately not detected automatically: every
   * fixed or sticky ancestor creates one, as does almost every `z-index`ed, translucent or isolated
   * one, and promoting through each would override layer ordering pages set on purpose. Without
   * native Popover API support the popup keeps its ordinary `z-index` stacking. Changes apply live
   * while open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Whether the last placement forced the top layer, so turning `topLayer` off demotes. */
  private placedTopLayer?: boolean;
  /** Anchor-offset distance (px) passed to Floating UI's `offset()` middleware. Can legitimately
   *  be negative (overlaps the popup with the trigger); NaN/non-finite falls back to the default. */
  @property({ converter: blankNumberConverter(8) }) distance = 8;
  /** Offset along the anchor's edge, in pixels — Floating UI's cross-axis offset. */
  @property({ converter: blankNumberConverter(0) }) skidding = 0;
  private _for = '';
  /**
   * Id of an element elsewhere in this popover's own root. It participates in positioning behind
   * a direct `.anchor`; when it resolves to a live HTML element and no trigger is slotted, that
   * element also owns click and ARIA. A slotted trigger still wins interaction ownership, and a
   * `showAt()` virtual anchor wins positioning while suppressing every DOM interaction owner.
   */
  @property({ reflect: true, converter: omittedEmptyStringConverter })
  get for(): string {
    return this._for;
  }
  set for(next: string | null) {
    this._for = next ?? '';
  }
  /** Element-reference counterpart of `for`, for an owner without an id or outside this popover's
   *  root. While connected it wins over `for` for both positioning and interaction; a slotted
   *  trigger still wins interaction and a direct `.anchor` still wins positioning. */
  @property({ attribute: false }) forElement: HTMLElement | null = null;
  /** Positioning-only element anchor. Takes precedence over `for` and the interaction owner, but
   *  never receives click listeners or generated ARIA. */
  @property({ attribute: false }) anchor: Element | null = null;
  /** Positioning-only virtual element: any object with a `getBoundingClientRect()` method and an
   *  optional `contextElement`, such as a text selection or a cursor position. Takes precedence
   *  over `anchor`, `for` and the interaction owner, but never receives click listeners or
   *  generated ARIA. It is re-measured on every reposition, stays in effect until replaced or
   *  cleared, and needs no DOM connection; `showAt()` still wins while active. A value without a
   *  callable `getBoundingClientRect()` is ignored, as if unset. */
  @property({ attribute: false }) virtualElement: LyraPopoverVirtualElement | null = null;
  /**
   * Additional light-dismiss containment while using a DOM anchor. Pointer presses within this
   * connected element and its composed descendants do not dismiss the popup. The boundary must
   * belong to this popover's document and appear in the event's composed path; use a closed
   * shadow tree's exposed host. It supplies no positioning, activation, ARIA, or focus
   * return. Configuration persists across close and reconnect. Virtual `showAt()` anchors use
   * their independent per-call `options.interactionBoundary` instead.
   * @default null
   */
  @property({ attribute: false }) interactionBoundary: Element | null = null;
  /**
   * Persistent focus-return target for Escape, light dismiss and `hide()`, for a popover opened by
   * code next to an element that is not its interaction owner (for example `anchor` plus
   * `trigger="manual"`), where focus would otherwise fall to the document body. It replaces the
   * slotted/`for` owner as the target and also applies to `showAt()`; it writes no ARIA on the
   * element. A per-call `show()`/`showAt()` `options.returnFocusTo` wins over it for that opening.
   * A target that is disconnected, disabled, inert or otherwise unfocusable at close falls back to
   * the default target. `hide({ focusTrigger: false })` still skips focus return. Persists across
   * close and reconnect.
   * Pass a callback to look up a replacement during focus return. A missing result uses the default.
   * @default null
   */
  @property({ attribute: false }) returnFocusTo: FocusReturnTarget | null = null;
  /** Suppresses the arrow that points at the anchor, wherever it would otherwise render. */
  @property({ type: Boolean, attribute: 'without-arrow', reflect: true }) withoutArrow = false;
  /** Where the arrow sits along the popup's edge. `anchor` tracks the anchor's centre. */
  @property({ attribute: 'arrow-placement', converter: declaredDefaultConverter('anchor') })
  arrowPlacement: LyraArrowPlacement = 'anchor';
  /** Keeps the arrow this far from the popup's corners, in pixels. */
  @property({ converter: blankNumberConverter(0), attribute: 'arrow-padding' }) arrowPadding = 0;
  /** Lays the trigger out at full width: the host becomes a block box and the `trigger` part and
   *  the slotted trigger element stretch to the host's inline size, for a trigger that sits in a
   *  form column or a sidebar like a block-level field. Off by default, which keeps the
   *  `inline-block` trigger. Positioning is unaffected; set `--lr-overlay-inline-size` or the
   *  dropdown's `sync` to size the popup as well. */
  @property({ type: Boolean, attribute: 'full-width-trigger', reflect: true }) fullWidthTrigger = false;
  private _trigger = 'click';
  /**
   * Space-separated list of the interactions that open the popover -- see
   * {@link LyraPopoverTrigger} for the keywords, which are `<lr-tooltip>`'s plus the popover-only
   * `hover-card` preview mode (no click pinning, no disclosure ARIA). Unrecognized
   * tokens are dropped and a list left with none resolves back to `'click'`, so the property always
   * reads back as a canonical list. `focus` means keyboard focus: the focused element must match
   * `:focus-visible` and the last input must not have been a pointer press; use `show()` for
   * scripted reveals. A click that opens a closed transient surface pins it and moves focus like
   * click mode; a click on an already-open one only pins it. This pinning also applies when the
   * trigger list explicitly combines `click` with `hover` or `focus`.
   * @type {string}
   * @default 'click'
   */
  @property()
  get trigger(): string {
    return this._trigger;
  }
  set trigger(next: string) {
    const normalized = normalizeTriggerList(next);
    if (normalized === this._trigger) return;
    const old = this._trigger;
    this._trigger = normalized;
    this.requestUpdate('trigger', old);
  }
  /** The resolved interaction keywords, always at least one. */
  private get triggerKeywords(): string[] {
    return this._trigger.split(' ');
  }
  /** `manual` beats every other keyword: a surface an author declared programmatic must not still
   *  be openable by a stray `hover` left beside it. */
  protected get isManualTrigger(): boolean {
    return this.triggerKeywords.includes('manual');
  }
  /** A hover card opens like `hover focus` but never pins and never stamps disclosure ARIA. */
  protected get isHoverCard(): boolean {
    return !this.isManualTrigger && this.triggerKeywords.includes('hover-card');
  }
  /** Whether `keyword` is one of the interactions currently allowed to open this popover. */
  protected opensOn(keyword: LyraPopoverTrigger): boolean {
    if (this.isHoverCard) return keyword === 'hover' || keyword === 'focus';
    return !this.isManualTrigger && this.triggerKeywords.includes(keyword);
  }
  /** Delay (ms) between a `hover`/`focus` interaction and the popover opening. NaN, negative and
   *  oversized values all normalize through `finiteDuration`.
   *  @default 0 */
  @property({ converter: blankNumberConverter(0), attribute: 'show-delay' }) showDelay = 0;
  /** Delay (ms) between the interaction ending and the popover closing again -- the grace period
   *  that lets a pointer cross the gap to the popup. Normalized like {@link showDelay}.
   *  @default 0 */
  @property({ converter: blankNumberConverter(0), attribute: 'hide-delay' }) hideDelay = 0;
  /**
   * Renders an invisible `[part='hover-bridge']` quad spanning the `distance` gap between the
   * trigger and the popup while a `hover` popover is open, so a pointer travelling between them
   * never leaves both at once and the popover does not close underneath it. Off by default: it is
   * only meaningful for `trigger="hover"`, and a page that keeps `distance` at `0` does not need
   * it.
   * @default false
   */
  @property({ type: Boolean, attribute: 'hover-bridge', reflect: true }) hoverBridge = false;
  /** Accessible name for the semantic popup. An authored host `aria-label` wins by presence,
   *  including an explicitly empty value, before this property or the localized role fallback;
   *  whitespace-only is ignored. */
  @property({ attribute: 'aria-label' }) accessibleLabel = '';
  private _popupRole: LyraPopupRole = 'dialog';
  /** Semantic role used by the popup. `dialog` (default) for a contextual surface, `menu` for an
   *  action menu, or `none` to render no role and no generated name so the slotted content owns
   *  its own semantics -- see `LyraPopupRole` for why a navigation disclosure needs that.
   *  Unsupported attribute values and untyped property writes normalize to `dialog` before the
   *  role or trigger ARIA is rendered.
   *  @default 'dialog' */
  @property({ attribute: 'popup-role', converter: POPUP_ROLE })
  get popupRole(): LyraPopupRole {
    return this._popupRole;
  }
  set popupRole(next: LyraPopupRole) {
    const normalized = POPUP_ROLE.normalize(next);
    if (normalized === this._popupRole) return;
    const old = this._popupRole;
    this._popupRole = normalized;
    this.requestUpdate('popupRole', old);
  }
  private _disabled = false;
  /** Prevents opening the popover -- pointer, keyboard, and programmatic `show()`/`open = true`
   *  are all refused while set. Becoming disabled also closes an already-open popover; initial
   *  `disabled` plus `open` markup/property state normalizes closed in either order. Mirrors
   *  `<lr-tooltip>`'s and `<lr-dropdown>`'s own `disabled`.
   *  @default false */
  @property({ type: Boolean, reflect: true })
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    const normalized = Boolean(next);
    if (normalized === this._disabled) return;
    const old = this._disabled;
    this._disabled = normalized;
    this.requestUpdate('disabled', old);
    if (normalized) this.cancelPendingTransition();
    if (normalized && this.open) {
      if (this.hasUpdated) void this.hide();
      else this.open = false;
    }
  }
  private triggerElement?: HTMLElement;
  private slottedTrigger?: HTMLElement;
  // Initial trigger binding also runs from `firstUpdated()`; see the shared timing contract.
  @query('slot[name="trigger"]') private triggerSlotElement?: HTMLSlotElement;
  /**
   * True while the surface was opened by a transient `hover`/`focus` interaction rather than a
   * click or a programmatic call. It gates two things: the surface closes again when the
   * interaction ends, and it never pulls focus (`onPopupPositioned()`), because a popover that
   * appeared because the pointer drifted over a trigger must not steal the caret from whatever
   * the user is actually typing into.
   */
  protected openedByInteraction = false;
  /** A click on the trigger pins a `hover`/`focus` popover open: the pointer leaving or focus
   *  moving away stops closing it, and the next click releases the pin and closes. Transient
   *  state -- reset on every close and on disconnect. */
  private pinned = false;
  /** True for exactly as long as a close is handing focus back to the trigger. Without it a
   *  `focus`-triggered popover reopens the instant it closes, because the restoration IS a focusin
   *  on the trigger -- and it reopens from inside `updated()`, which is also what trips Lit's
   *  change-in-update warning. */
  private suppressTriggerFocusOpen = false;
  private readonly delayTimer = new OverlayDelayTimer();
  @state() private resolvedSide: 'top' | 'bottom' | 'left' | 'right' = 'bottom';
  @state() private anchorPositioned = false;
  /** Removes the settled-closed popup from layout (`[hidden]` -> `display:none`) so its stale
   *  placed coordinates and full slotted-content box stop contributing to whatever ancestor
   *  establishes its CSS containing block. Starts `true` (never-opened popups stay out of
   *  layout), clears as soon as `open` becomes true -- before positioning runs, so the popup is
   *  still a real, measurable box -- and is set back only once the close transition has settled
   *  (`lr-after-hide`), preserving the existing visibility/opacity fade in the meantime. Mirrors
   *  `LyraSelect`'s `listboxHidden`. */
  @state() private popupHidden = true;
  /** Set for the duration of `disconnectedCallback()`. A keyed move (a `repeat()` reorder)
   *  queues disconnect then connect on this element; a nested DOM operation inside the disconnect
   *  teardown (releasing a slotted menu, trigger attributes) can make the engine run the queued
   *  connect *before* that teardown finishes, which would then undo the reconnect. */
  private disconnecting = false;
  private reconnectedWhileDisconnecting = false;
  private positionedAnchor?: Element | VirtualAnchor;
  private positioningDirection?: 'ltr' | 'rtl';
  private directionChanged = false;
  private readonly anchorIdentity = new OverlayAnchorIdentity();
  private accessibleTriggerAria?: AriaOwnershipLease;
  private accessibleTriggerObserver?: MutationObserver;
  private readonly triggerUpgrades = new CustomElementUpgradeObserver(() => {
    if (this.isConnected) this.syncTriggerA11y();
  });
  /** The virtual anchor set by `showAt()`, taking priority over `trigger` for positioning while
   *  set. Cleared whenever the popover closes, so a later `open = true` with no fresh `showAt()`
   *  call reverts to plain trigger-based behavior. */
  private virtualAnchor?: VirtualAnchor;
  /** The per-call `options.returnFocusTo` from the `show()` or `showAt()` call that opened (or
   *  last re-targeted) the popover, if any. Wins over the `returnFocusTo` property and is cleared
   *  whenever the popover closes -- see `restoreFocusTarget()`. */
  private callReturnFocusTo?: FocusReturnTarget;
  /** Explicit light-dismiss containment for the current virtual anchor, without trigger ownership. */
  private virtualInteractionBoundary?: Element;
  private cleanup?: DeferredOperationHandle;
  private readonly transientRevealFrame = new OwnerAnimationFrameWaiter(this);
  private positioningGeneration = 0;
  /** Registered with the shared overlay manager while every popover is open, so one topmost stack
   *  owns Escape and focus restoration. */
  private overlayHandle?: OverlayHandle;
  private readonly generatedHostId = nextId('popover');
  private readonly popupId = nextId('popover-popup');
  private readonly outsidePress = new DocumentPointerListener(this, event => this.onDocumentPointer(event));
  private hostIdObserver?: MutationObserver;
  private hostIdObserverDocument?: Document;
  private hostIdObserverGeneration = 0;
  private connectionSequence = 0;
  private readonly popoverInternals = attachInternalsSafely(this);

  /** Subclass seam for mapped overlays whose public distance default differs from the popover. */
  protected get defaultDistance(): number {
    return DEFAULT_DISTANCE;
  }

  /** The strategy this component resolves to when nothing has been authored. A subclass keeps its
   *  own mirrored default here rather than changing the shared property's meaning. */
  protected get defaultPositioningStrategy(): PlaceStrategy {
    return 'fixed';
  }

  /** The strategy the positioner will use, including an authored same-as-default property value
   *  and the inherited custom-property fallback. Subclasses that change positioning behavior must
   *  use this resolver instead of inferring explicitness from reflected attributes. */
  protected get resolvedPositioningStrategy(): PlaceStrategy {
    return resolveEffectivePositioningStrategy(
      this,
      this.strategy.authored,
      this.defaultPositioningStrategy,
    );
  }

  /** Positioning hook for mapped overlays that expose Floating UI's sync surface. */
  protected get positioningSync(): PlaceSync | undefined {
    return undefined;
  }

  /** Registry namespace and token fallbacks are override seams for mapped dropdowns. */
  protected get animationNamespace(): string {
    return 'popover';
  }
  protected animationDurationProperties(showing: boolean): readonly string[] {
    return [showing ? '--show-duration' : '--hide-duration', '--lr-duration-fast'];
  }

  /** Additive part aliases for mapped subclasses. `popup`/`content` remain present. */
  protected get popupPartNames(): string {
    const parts = ['popup', 'dialog', 'popup__popup'];
    return parts.join(' ');
  }
  protected get contentPartNames(): string {
    const parts = ['content', 'body'];
    return parts.join(' ');
  }

  /** The role announced by the interaction trigger. Mapped subclasses can keep this semantic
   * invariant even when their positioned wrapper is deliberately presentation-only. */
  protected get triggerPopupRole(): LyraPopupRole {
    return this.popupRole;
  }

  /** Semantic role owned by the positioned surface. Dropdown overrides this because its contained
   * menu is the real role/name owner and the outer element contributes positioning chrome only.
   * `'none'` reaches the same undefined result by author request rather than by subclass. */
  protected get popupSurfaceRole(): LyraPopupRole | undefined {
    return this.popupRole === 'none' ? undefined : this.popupRole;
  }

  /** Resolved popup name, also available to a mapped subclass that delegates role ownership to a
   * contained semantic component. An authored empty label is preserved; whitespace-only is ignored. */
  protected get effectivePopupLabel(): string {
    return hostAriaLabel(this) ?? normalizeLabel(this.accessibleLabel) ??
      this.localize(this.triggerPopupRole === 'menu' ? 'menuLabel' : 'popover');
  }

  /** Subclasses can retain a different arrow default without forking rendering/positioning. */
  protected get rendersArrow(): boolean {
    return !this.withoutArrow;
  }

  /** Part tokens on the arrow; the resolved side is appended to them. Mapped subclasses can add
   *  their own aliases. */
  protected get arrowPartNames(): string {
    return 'arrow popup__arrow';
  }

  /** The bridge only exists while a hover popover is actually open: it is a full-viewport element
   *  clipped to the trigger/popup quad, and one left behind while closed would be an invisible
   *  hit-test surface over the page. */
  protected get rendersHoverBridge(): boolean {
    return this.hoverBridge && this.opensOn('hover') && this.open;
  }

  /** Subclass opening invariant, checked for initial property/attribute replay and every later
   * imperative `show()`. A disabled popover is never eligible to open. */
  protected get canOpen(): boolean {
    return !this.disabled;
  }

  /** Generic popovers project their default slot directly. A mapped subclass can insert an owned
   * interaction controller without replacing the trigger/popup shell. */
  protected renderPopupContent(): unknown {
    return html`<slot></slot>`;
  }

  /** Trigger-key extension point. Generic popovers deliberately retain click-only toggling. */
  protected onTriggerKeyDown(_event: KeyboardEvent): void {}

  /** A `for` trigger lives outside the shadow wrapper that normally delegates key events. */
  private onExternalTriggerKeyDown = (event: KeyboardEvent): void => {
    this.onTriggerKeyDown(event);
  };

  /** Lets a mapped subclass include a separate containing element in its dismiss boundary. */
  protected isInsideLightDismissBoundary(path: EventTarget[]): boolean {
    const boundary = this.virtualAnchor ? this.virtualInteractionBoundary : this.interactionBoundary;
    return path.includes(this)
      || (this.triggerElement != null && path.includes(this.triggerElement))
      || (boundary != null && boundary.isConnected
        && boundary.ownerDocument === this.ownerDocument && path.includes(boundary));
  }

  /** Runs once when a newly opened/re-anchored popup has completed its first placement and is no
   *  longer visibility-hidden. Focus cannot reliably enter a visibility-hidden subtree in Firefox
   *  or WebKit, so autofocus and mapped menu focus wait for this readiness boundary. */
  protected onPopupPositioned(): void {
    // A hover- or keyboard-focus-opened surface never pulls focus: the user did not ask to go
    // there, and moving the caret out from under them is the exact defect `trigger="hover"` would
    // otherwise ship.
    if (this.openedByInteraction) return;
    this.overlayHandle?.focusAutofocus();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Resolving inherited CSS direction can flush layout. Read it when the popup needs placement.
    const direction = this.open ? this.effectiveDirection : this.positioningDirection;
    this.directionChanged = direction !== this.positioningDirection;
    this.positioningDirection = direction;
    const lostVirtualElement = changed.has('virtualElement') &&
      liveVirtualElement(changed.get('virtualElement') as LyraPopoverVirtualElement | null | undefined) &&
      !liveVirtualElement(this.virtualElement);
    const lostForAnchor =
      (changed.has('for') && Boolean(changed.get('for'))) ||
      (changed.has('forElement') && changed.get('forElement') != null);
    // `?? null`: an `undefined` argument would fall back to the stale `triggerElement` default,
    // which still points at the owner just cleared, so the close would slip to `updated()`.
    if (
      (this.anchorIdentity.lostAnchorProperty(changed, this.anchor) || lostVirtualElement || lostForAnchor) &&
      this.open && !this.resolveAnchor(this.resolveInteractionTrigger() ?? null)
    ) {
      void this.forceClose({ focusTrigger: false });
    }
    // `anchorPositioned` gates `?data-hidden`, keeping the popup invisible until Floating UI has
    // placed it. Clearing it from `updated()` flipped a `@state` true -> false after the update
    // had completed, which schedules a whole second render for no visible gain and trips Lit's
    // change-in-update warning. On close it is a pure derivation of `open`, so it belongs here,
    // before render: the same render already hides the popup via `!this.open`.
    if (changed.has('open') && !this.open) this.anchorPositioned = false;
    // `popupHidden` gates the settled-closed `[hidden]` attribute. Clearing it here too, before
    // render, rather than from `updated()` (where select.class.ts's own equivalent `listboxHidden`
    // clear lives) avoids scheduling a second render and Lit's change-in-update warning for this
    // component specifically: unlike select's plain reactive `open`, this class routes every open
    // through `setOpen()` while a lifecycle promise is already in flight, and a same-render
    // derivation reveals the popup for positioning exactly as promptly.
    if (changed.has('open') && this.open) this.popupHidden = false;
    // A new anchor is likewise knowable before render: `position()`/`reposition()` runs from
    // `updated()` and clears this the moment it sees the anchor differs from the one it last placed
    // against, which flips the state after the update completed and buys a second render. Deriving
    // it here hides the popup in the *same* render that adopts the new anchor -- also the more
    // correct paint, since the old coordinates are already stale by then.
    if (changed.has('anchor') || changed.has('virtualElement') || changed.has('for') || changed.has('forElement')) {
      this.anchorPositioned = false;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('trigger')) {
      // A delayed open/close armed under the previous mode is no longer something any interaction
      // asked for, and a pin only means anything to a transient mode.
      this.cancelPendingTransition();
      if (!this.opensOn('hover') && !this.opensOn('focus')) this.pinned = false;
    }
    // Re-arm an already-pending transition against the new delay, so shortening it takes effect on
    // the transition currently waiting rather than only on the next one.
    if (changed.has('showDelay') && this.delayTimer.pendingDirection === 'show') {
      this.requestDelayedTransition(true, true);
    }
    if (changed.has('hideDelay') && this.delayTimer.pendingDirection === 'hide') {
      this.requestDelayedTransition(false, true);
    }
    if (changed.has('for') || changed.has('forElement') || changed.has('anchor') || changed.has('open')) {
      this.syncAnchorIdentityObservation();
    }
    // The repositioning block below places the popup once for a changed owner.
    if (changed.has('for') || changed.has('forElement')) this.syncInteractionTrigger(false, false);
    else if (changed.has('trigger')) this.syncTriggerA11y();
    if (changed.has('anchor') || changed.has('virtualElement')) this.syncExternalTriggerState();
    if (changed.has('returnFocusTo') && !changed.has('open') && this.overlayHandle?.isActive()) {
      this.overlayHandle.updateRestoreFocusTo(this.restoreFocusTarget());
    }
    if (
      this.directionChanged ||
      changed.has('open') ||
      changed.has('placement') ||
      changed.has('positioningStrategy') ||
      changed.has('topLayer') ||
      changed.has('hoverBridge') ||
      changed.has('trigger') ||
      changed.has('distance') ||
      changed.has('skidding') ||
      changed.has('for') ||
      changed.has('forElement') ||
      changed.has('anchor') ||
      changed.has('virtualElement') ||
      changed.has('withoutArrow') ||
      changed.has('arrowPlacement') ||
      changed.has('arrowPadding') ||
      changed.has('popupRole')
    ) {
      if (this.open && this.isConnected) this.positionPopup();
      else if (changed.has('open')) this.invalidatePositioning();
      // Scoped to a real open/close transition -- a placement/distance-only
      // change re-runs this whole block to reposition, but must not toggle the
      // document listener when `open` itself didn't change. The lifecycle
      // events themselves are emitted from show()/hide(), before the state flips.
      if (changed.has('open')) {
        if (this.open) {
          if (this.isConnected) {
            this.startLightDismiss();
            this.activatePopoverOverlay();
          }
        } else {
          // `anchorPositioned` is cleared in willUpdate(); `positionedAnchor` is not reactive.
          this.pinned = false;
          this.openedByInteraction = false;
          this.cancelPendingTransition();
          this.positionedAnchor = undefined;
          this.stopLightDismiss();
          this.suppressTriggerFocusOpen = true;
          try {
            this.overlayHandle?.deactivate();
          } finally {
            this.suppressTriggerFocusOpen = false;
          }
          this.overlayHandle = undefined;
          this.virtualAnchor = undefined;
          this.callReturnFocusTo = undefined;
          this.virtualInteractionBoundary = undefined;
          this.syncInteractionTrigger();
        }
      }
      if (this.isConnected) this.syncTriggerA11y();
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Bind a trigger already present at connect so it receives interactions; duplicate delivery
    // is ignored by the collector.
    // Defer because an already-open popover can reach positionPopup() and update reactive
    // anchorPositioned here, triggering Lit's post-update warning.
    const slot = this.triggerSlotElement;
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => this.collectTriggerFromSlot(s));
    });
  }

  override connectedCallback(): void {
    if (this.disconnecting) {
      // Re-entrant reconnect: replayed once the teardown in progress has finished.
      this.reconnectedWhileDisconnecting = true;
      return;
    }
    super.connectedCallback();
    this.connectionSequence = ++popoverConnectionSequence;
    this.syncGroupMembership();
    // On the host, not the trigger: focus moving OUT of slotted popup content fires `focusout` on
    // that content, which never reaches a listener bound to the trigger element.
    this.addEventListener('focusin', this.onSurfaceFocusIn);
    this.addEventListener('focusout', this.onSurfaceFocusOut);
    // Initial `open` markup is state, not a lifecycle transition, so reconcile it without events.
    // A server-rendered shadow root defers this browser-only ownership decision until after its
    // first hydration render, preserving the server's initial open-state identity.
    this.updateBrowserDerivedState(() => this.reconcileInitialPopoverPeers());
    this.syncAnchorIdentityObservation();
    if (!this.id) this.id = this.generatedHostId;
    this.observeHostId();
    this.syncInteractionTrigger();
    // A reconnect (e.g. a drag-and-drop reparent keeping this same element
    // instance) fires disconnectedCallback then connectedCallback
    // synchronously with no update in between, so updated() never reruns to
    // notice `open` is still true -- restore the light-dismiss listener and
    // the Floating UI positioner subscription it dropped. No lifecycle event is
    // emitted: reconnecting an already-open popover is not an open transition,
    // and `lr-show` was already announced when `open` became true.
    if (this.hasUpdated && this.open) {
      const wasPreviouslyActivated = this.overlayHandle?.isActive() === true;
      this.startLightDismiss();
      if (wasPreviouslyActivated) this.overlayHandle!.resume();
      else this.activatePopoverOverlay();
      this.popupHidden = false;
      this.positionPopup();
    }
  }
  override disconnectedCallback(): void {
    this.disconnecting = true;
    try {
      this.teardownOnDisconnect();
      super.disconnectedCallback();
    } finally {
      this.disconnecting = false;
    }
    if (this.reconnectedWhileDisconnecting) {
      this.reconnectedWhileDisconnecting = false;
      if (this.isConnected) this.connectedCallback();
    }
  }

  protected teardownOnDisconnect(): void {
    this.connectionSequence = 0;
    this.groupMembers?.delete(this);
    this.groupMembers = undefined;
    this.anchorIdentity.stop();
    this.invalidatePositioning();
    this.stopLightDismiss();
    this.resetHostIdObserver();
    this.overlayHandle?.suspend();
    this.triggerElement?.removeEventListener('click', this.onTriggerClick);
    this.triggerElement?.removeEventListener('keydown', this.onExternalTriggerKeyDown);
    if (this.triggerElement) this.unbindTriggerInteractions(this.triggerElement);
    this.releaseTriggerA11y();
    this.triggerElement = undefined;
    this.removeEventListener('focusin', this.onSurfaceFocusIn);
    this.removeEventListener('focusout', this.onSurfaceFocusOut);
    // Transient interaction state, per the library's reset-on-disconnect rule: a pin taken before
    // a drag-and-drop reparent must not outlive the move and strand the surface open.
    this.cancelPendingTransition();
    this.virtualInteractionBoundary = undefined;
    this.pinned = false;
    this.openedByInteraction = false;
    // A pending after-event must not announce a transition the detached element left behind.
    this.disclosure.reset();
    this.popupHidden = true;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.cancelPendingTransition();
    this.invalidatePositioning();
    this.anchorIdentity.stop();
    this.resetHostIdObserver();
    this.releaseTriggerA11y();
  }
  private syncAnchorIdentityObservation(): void {
    this.anchorIdentity.stop();
    // A `for` target can be inserted or replaced while closed and owns interaction, so it remains
    // observable, and so does a `forElement` owner, whose removal must release its listeners and
    // ARIA. A direct anchor has no interaction contract and only needs structural tracking while an
    // open surface is actively positioned against it. Slotted triggers use slotchange.
    const forElement = this.forElement ?? undefined;
    const directAnchor = this.open ? (this.anchor ?? forElement) : forElement;
    this.anchorIdentity.observe(this, directAnchor, this.for, () => this.anchor ?? this.forElement, (directAnchorRemoved) => {
      // The trigger's own subtree and upgrade observers re-sync an unchanged trigger.
      if (this.resolveInteractionTrigger() !== this.triggerElement) this.syncInteractionTrigger();
      if (!this.open) return;
      const nextAnchor = this.resolveAnchor();
      if (directAnchorRemoved && !nextAnchor) {
        void this.forceClose({ focusTrigger: false });
        return;
      }
      if (nextAnchor !== this.positionedAnchor) this.positionPopup();
    });
  }

  /** The `forElement` reference while it is connected in this popover's document. */
  private get connectedForElement(): HTMLElement | undefined {
    const element = this.forElement;
    return element?.isConnected && element.ownerDocument === this.ownerDocument ? element : undefined;
  }

  private resolveInteractionTrigger(): HTMLElement | undefined {
    return resolveOverlayInteractionTrigger(
      this, this.virtualAnchor, this.slottedTrigger ?? this.connectedForElement, this.for,
    );
  }

  /** Without a slotted trigger the host has nothing of its own to lay out when an external owner
   *  or a persistent positioning source drives it. A transient `showAt()` anchor keeps the host
   *  box, so opening one never shifts the surrounding layout. */
  private syncExternalTriggerState(): void {
    setCustomState(
      this.popoverInternals,
      'external-trigger',
      Boolean(!this.slottedTrigger && (this.for || this.forElement || this.anchor || liveVirtualElement(this.virtualElement))),
    );
  }

  private syncInteractionTrigger(slotChanged = false, reposition = true): void {
    if (!this.isConnected) return;
    const next = this.resolveInteractionTrigger();
    this.syncExternalTriggerState();
    if (next === this.triggerElement && !slotChanged) {
      // Re-resolve a custom trigger's real focus target after late upgrade without interpreting an
      // unrelated root mutation as the loss of an initially undistributed declarative trigger.
      this.syncTriggerA11y();
      return;
    }
    this.cancelPendingTransition();
    const previous = this.triggerElement;
    previous?.removeEventListener('click', this.onTriggerClick);
    previous?.removeEventListener('keydown', this.onExternalTriggerKeyDown);
    if (previous) this.unbindTriggerInteractions(previous);
    this.triggerElement = next;
    this.triggerUpgrades.disconnect();
    if (this.triggerElement && this.triggerElement !== this.slottedTrigger) {
      this.triggerElement.addEventListener('click', this.onTriggerClick);
      this.triggerElement.addEventListener('keydown', this.onExternalTriggerKeyDown);
    }
    // `mouseenter`/`mouseleave` do not bubble, so they bind to the interaction owner itself for
    // BOTH shapes -- a slotted trigger's own node and a `for` target alike. The shadow
    // `[part="trigger"]` wrapper cannot stand in for it: a `for` trigger is not inside it at all.
    // `focusin`/`focusout` DO bubble, but only within the tree they happen in, so the same call
    // adds them for an out-of-host `for` target (see triggerNeedsOwnFocusListeners()).
    if (this.triggerElement) this.bindTriggerInteractions(this.triggerElement);
    this.syncTriggerA11y();
    if (this.open) {
      // A replacement trigger inherits no hover or focus hold from the node it replaced.
      const released = previous && next && this.openedByInteraction && !this.pinned &&
        ![next, this].some(isHovered) &&
        !this.isWithinPopoverSurface(deepActiveElementIn(this.ownerDocument));
      if (released || !this.resolveAnchor()) {
        void this.forceClose({ focusTrigger: false });
        return;
      }
      this.updatePopoverRestoreFocusTarget();
      if (reposition) this.positionPopup();
    } else if (this.isHoverCard && next && next !== previous && isHovered(next)) {
      // The pointer is already resting on a newly assigned owner, so no mouseenter will follow.
      // Deferred: this can run from updated(), where an inline open would be a change-in-update.
      this.requestDelayedTransition(true, true);
    }
  }
  /** Registers every open popover with the shared, topmost-stack-aware overlay manager. Popovers
   *  remain nonmodal and non-focus-trapping; the manager owns Escape and restoration to
   *  `restoreFocusTarget()`. */
  private activatePopoverOverlay(): void {
    if (!this.isConnected || this.overlayHandle?.isActive()) return;
    this.overlayHandle = activateNonmodalOverlay({
      host: this,
      panel: () => this.renderRoot.querySelector('[part~="popup"]') as HTMLElement | null,
      onEscape: () => void this.hide(),
      restoreFocusTo: this.restoreFocusTarget(),
    });
  }

  /**
   * The focus-return target handed to the overlay manager. Precedence: the per-call
   * `options.returnFocusTo` of `show()`/`showAt()`, then the `returnFocusTo` property, then the
   * default -- the semantic interaction owner for DOM anchors, nothing for a virtual anchor. With
   * no explicit target the default is passed through unchanged. An explicit target is resolved
   * at close: one that is disconnected, in another document, disabled, inert or otherwise not
   * focusable falls back to that default, so focus lands where it would have without it.
   */
  private restoreFocusTarget(): NonNullable<NonmodalOverlayActivationOptions['restoreFocusTo']> | null {
    const virtual = this.virtualAnchor !== undefined;
    const fallback = (): HTMLElement | null => (virtual ? null : this.accessibleTrigger);
    const explicit = this.callReturnFocusTo ?? this.returnFocusTo ?? undefined;
    if (!explicit) return fallback();
    return () => {
      const element = resolveFocusReturnTarget(explicit, this.ownerDocument);
      const target = element ? resolveOverlayAccessibleTrigger(element) : null;
      return target && isComposedFocusAvailable(target) ? target : fallback();
    };
  }

  /** Updates the eventual focus-return target without changing this popover's overlay-stack
   *  identity. Re-registering would promote an underlying popover above a newer overlay and, when
   *  this popover is already topmost, briefly move focus into the overlay underneath. */
  private updatePopoverRestoreFocusTarget(): void {
    const target = this.restoreFocusTarget();
    if (this.overlayHandle?.isActive()) {
      this.overlayHandle.updateRestoreFocusTo(target);
      return;
    }
    this.activatePopoverOverlay();
  }
  /**
   * Opens the popover anchored to an arbitrary rectangle instead of any DOM anchor -- for
   * anchoring to a graph node, a canvas pixel, a chart datum, or any other non-DOM location.
   * `width`/`height` default to `0` (a point). Positions exactly as `place()` would against a real
   * element (flip/shift/RTL all apply unchanged).
   *
   * A virtual anchor has no DOM node, so `autoUpdate()` can't track it moving on its own -- call
   * `showAt()` again with fresh coordinates to re-anchor an already-open popover (e.g. on a graph
   * pan/zoom tick); the popover stays open across such a call, it does not toggle. Pass
   * `rect.contextElement` (a real, still-connected element near the virtual point) when available
   * so `autoUpdate()` has something to observe for ancestor-scroll/resize tracking; omitting it
   * still works, it just means only explicit re-`showAt()` calls keep the popover anchored.
   *
   * While the virtual anchor is active, no slotted/`for` element owns click or generated ARIA.
   * `options.interactionBoundary` optionally keeps pointer presses within a connected element
   * (including its composed descendants) inside the light-dismiss boundary. It does not supply
   * positioning, click handling, generated ARIA, or focus return; the caller owns activation.
   * Only elements in this popover's document qualify. Each call replaces the boundary; omitting
   * it clears the previous one. Closing or disconnecting also clears it.
   * A virtual anchor also has no `.focus()`. Escape, light dismiss, and programmatic close return
   * focus to `options.returnFocusTo` when supplied, else to the `returnFocusTo` property when set,
   * or skip focus-return entirely otherwise --
   * refocusing the right place after a virtual anchor closes is the host's responsibility, since
   * Lyra can't assume how e.g. a graph node's own keyboard model wants focus back.
   * Non-finite coordinates or dimensions are ignored and leave the current open/anchor state
   * unchanged.
   */
  showAt(
    rect: OverlayVirtualRect,
    options?: { returnFocusTo?: FocusReturnTarget | undefined; interactionBoundary?: Element | undefined },
  ): void {
    const normalizedRect = normalizeVirtualRect(rect);
    if (!normalizedRect) return;
    const previousAnchor = this.virtualAnchor;
    const previousReturnFocusTo = this.callReturnFocusTo;
    const previousInteractionBoundary = this.virtualInteractionBoundary;
    this.virtualAnchor = virtualAnchorFromRect(normalizedRect);
    // An untyped caller's `null` clears a previous per-call target, the same as omitting it.
    this.callReturnFocusTo = options?.returnFocusTo ?? undefined;
    this.virtualInteractionBoundary = options?.interactionBoundary;
    this.syncInteractionTrigger();
    if (this.open) {
      this.updatePopoverRestoreFocusTarget();
      this.positionPopup();
      return;
    }
    void this.show();
    if (this.open) return;
    this.virtualAnchor = previousAnchor;
    this.callReturnFocusTo = previousReturnFocusTo;
    this.virtualInteractionBoundary = previousInteractionBoundary;
    this.syncInteractionTrigger();
  }
  /** Resolves what the popup is positioned against: an explicit virtual anchor first, then
   *  `virtualElement`, the direct `anchor`, a connected `forElement`, the `for` idref, and finally
   *  the interaction owner -- so `forElement` positions the popup even beside a slotted trigger,
   *  which still owns interaction. The shared chain is the one `<lr-tooltip>` resolves. */
  private resolveAnchor(
    trigger: Element | null | undefined = this.triggerElement,
  ): Element | VirtualAnchor | null {
    const direct = this.anchor;
    const liveDirect = direct !== null && ((direct as Partial<Element>).nodeType !== 1 || direct.isConnected);
    const anchor = liveDirect ? direct : this.connectedForElement ?? direct;
    return resolveOverlayAnchor(this, {
      virtualAnchor: this.virtualAnchor,
      anchor: liveVirtualElement(this.virtualElement) ? this.virtualElement : anchor,
      for: this.connectedForElement ? '' : this.for,
      trigger,
    });
  }
  protected positionPopup(): void {
    if (!this.renderRoot) return;
    this.invalidatePositioning();
    const popup = this.renderRoot.querySelector('[part~="popup"]') as HTMLElement | null;
    const arrowElement = this.renderRoot.querySelector('[part~="arrow"]') as HTMLElement | null;
    const bridgeElement = this.renderRoot.querySelector('[part~="hover-bridge"]') as HTMLElement | null;
    const anchor = this.resolveAnchor();
    if (!this.open || !anchor || !popup) {
      this.positionedAnchor = undefined;
      this.anchorPositioned = false;
      return;
    }
    if (anchor !== this.positionedAnchor) {
      this.anchorPositioned = false;
    }
    const generation = this.positioningGeneration;
    if (this.openedByInteraction && !this.anchorPositioned) {
      // A rendering update processes queued document autofocus before animation-frame callbacks.
      // Keep newly revealed hover/focus content hidden through that step, so its native candidates
      // are discarded without changing caller attributes or moving the caller's current focus.
      // Placement readiness includes this barrier; closing or disconnecting cancels its frame.
      this.cleanup = Object.assign(() => this.transientRevealFrame.cancel(), {
        ready: this.transientRevealFrame.wait().then(current => {
          if (!current || generation !== this.positioningGeneration || !this.open ||
            this.resolveAnchor() !== anchor) return false;
          this.startPositioning(generation, anchor, popup, arrowElement, bridgeElement);
          return this.cleanup?.ready ?? false;
        }),
      });
      return;
    }
    this.startPositioning(generation, anchor, popup, arrowElement, bridgeElement);
  }

  private invalidatePositioning(): void {
    this.positioningGeneration++;
    this.cleanup?.();
    this.cleanup = undefined;
  }

  private startPositioning(
    generation: number,
    anchor: Element | VirtualAnchor,
    popup: HTMLElement,
    arrowElement: HTMLElement | null,
    bridgeElement: HTMLElement | null,
  ): void {
    // Placement never demotes on its own, so leaving `topLayer` releases the forced promotion
    // here; the run below promotes again only if an ancestor traps the popup.
    this.placedTopLayer = syncTopLayerRelease(popup, this.placedTopLayer, this.topLayer);
    const operation = deferredPlaceReady(anchor, popup, {
      placement: rtlAwarePlacement(this.placement, this),
      ...topLayerPlacement(this.topLayer, this.resolvedPositioningStrategy),
      offset: finiteNumber(this.distance, this.defaultDistance) + this.arrowTipAllowance(arrowElement, popup),
      skidding: finiteNumber(this.skidding, 0),
      sync: this.positioningSync,
      arrow: this.rendersArrow && arrowElement ? arrowElement : undefined,
      arrowPadding: Math.max(0, finiteNumber(this.arrowPadding, 0)),
      hoverBridge: this.rendersHoverBridge && bridgeElement ? bridgeElement : undefined,
      onPlaced: ({ placement, arrow }) => {
        if (generation !== this.positioningGeneration) return;
        const becamePositioned = !this.anchorPositioned || this.positionedAnchor !== anchor;
        this.positionedAnchor = anchor;
        this.anchorPositioned = true;
        // onPopupPositioned()'s whole contract is "the popup is no longer visibility-hidden" --
        // true the instant this callback ran when data-hidden was removed imperatively here, but
        // anchorPositioned reactively driving that removal now defers it to Lit's own update.
        // Wait for that update to actually commit before handing off to focus-dependent callers.
        const side = applyOverlayArrow(arrowElement, {
          placement,
          coords: arrow,
          enabled: this.rendersArrow,
          arrowPlacement: this.arrowPlacement,
          arrowPadding: Math.max(0, finiteNumber(this.arrowPadding, 0)),
          rtl: this.effectiveDirection === 'rtl',
          sizeProperty: '--arrow-size',
          fallbackSizeProperty: '--lr-overlay-arrow-size',
        });
        if (side !== this.resolvedSide) this.resolvedSide = side;
        void this.updateComplete.then(() => {
          if (
            generation !== this.positioningGeneration ||
            !this.open ||
            this.resolveAnchor() !== anchor
          ) {
            return;
          }
          if (becamePositioned && this.openingFocus?.()) this.onPopupPositioned();
        });
      },
    });
    this.cleanup = operation;
    void operation.ready.then(positioned => {
      if (!positioned && generation === this.positioningGeneration && this.open) {
        void this.forceClose({ focusTrigger: false });
      }
    });
  }
  /** A surface whose mapped default sits flush against its anchor (`<lr-dropdown>`) measures
   *  `distance` to the tip of a shown arrow rather than to its panel edge, so that flush default
   *  touches the anchor instead of the arrow covering it. The rotated square is centred on the
   *  panel's padding edge, so its tip lies half a diagonal out, less the panel's own border. A
   *  generic popover keeps measuring to the panel: its default gap already holds the arrow. */
  private arrowTipAllowance(arrowElement: HTMLElement | null, popup: HTMLElement): number {
    if (this.defaultDistance !== 0 || !this.rendersArrow || !arrowElement) return 0;
    const square = Math.max(arrowElement.offsetWidth, arrowElement.offsetHeight);
    const view = this.ownerDocument.defaultView;
    const border = view ? Number.parseFloat(view.getComputedStyle(popup).borderTopWidth) || 0 : 0;
    return Math.max(0, square * Math.SQRT1_2 - border);
  }

  private syncTriggerA11y(): void {
    // SSR/hydration shims can connect the host before Lit establishes a render root. The trigger
    // still receives its state immediately; the first completed render resynchronizes `controls`
    // to the real popup without reading through an unavailable root during upgrade.
    const renderRoot = this.renderRoot as ShadowRoot | undefined;
    const popup = renderRoot?.querySelector<HTMLElement>('[part~="popup"]') ?? null;
    const contribution = {
      attributes: {
        // A null value is skipped by the ARIA lease, so `'none'` leaves any author-written
        // aria-haspopup on the trigger untouched instead of stamping an invalid literal 'none'.
        'aria-haspopup': this.triggerPopupRole === 'none' ? null : this.triggerPopupRole,
        'aria-expanded': this.open ? 'true' : 'false',
      },
      controls: popup ? [popup] : [],
    };
    const accessibleTrigger = this.accessibleTrigger;
    this.observeAccessibleTrigger(accessibleTrigger);
    // An unresolved/disabled custom trigger may still resolve to its generic host. Do not give
    // that wrapper widget state while waiting for its real control to become available.
    const semanticTrigger = accessibleTrigger && !this.isHoverCard && supportsTriggerExpansion(accessibleTrigger)
      ? accessibleTrigger : null;
    if (this.accessibleTriggerAria) {
      this.accessibleTriggerAria.update(semanticTrigger, contribution);
    } else {
      this.accessibleTriggerAria = acquireAriaOwnership(semanticTrigger, contribution);
    }
    if (this.overlayHandle?.isActive() && !this.virtualAnchor) {
      this.overlayHandle.updateRestoreFocusTo(this.restoreFocusTarget());
    }
  }

  private get accessibleTrigger(): HTMLElement | null {
    const trigger = this.triggerElement;
    if (!trigger) return null;
    return resolveOverlayAccessibleTrigger(trigger);
  }

  private observeAccessibleTrigger(target: HTMLElement | null): void {
    this.accessibleTriggerObserver?.disconnect();
    const trigger = this.triggerElement;
    if (!trigger || !this.isConnected) return;
    const view = this.ownerDocument.defaultView;
    if (view?.MutationObserver) {
      this.accessibleTriggerObserver ??= new view.MutationObserver(() => {
        if (this.isConnected) this.syncTriggerA11y();
      });
      const roots = new Set<Node>([trigger]);
      if (trigger.shadowRoot) roots.add(trigger.shadowRoot);
      let current: Node | null = target;
      while (current && current !== trigger) {
        const root: Node = current.getRootNode();
        if (root.nodeType !== 11 || !('host' in root)) break;
        roots.add(root);
        current = (root as ShadowRoot).host;
      }
      for (const root of roots) this.accessibleTriggerObserver.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['role', 'tabindex', 'disabled', 'href', 'type'],
      });
    }
    this.triggerUpgrades.observeElement(trigger);
  }

  private releaseTriggerA11y(): void {
    this.accessibleTriggerObserver?.disconnect();
    this.accessibleTriggerObserver = undefined;
    this.triggerUpgrades.disconnect();
    this.accessibleTriggerAria?.release();
    this.accessibleTriggerAria = undefined;
  }
  private onTriggerSlotChange = (event: Event): void => {
    this.collectTriggerFromSlot(event.target as HTMLSlotElement);
  };

  /**
   * Reads the named `trigger` slot's currently assigned element and applies it -- wired as the
   * `slotchange` handler for later mutations and called from `firstUpdated()` for initial
   * assignment.
   * Idempotent: a second call that reads back the same assigned element is a no-op past the
   * `next === this.slottedTrigger` guard.
   */
  private collectTriggerFromSlot(slot: HTMLSlotElement): void {
    const next = slot.assignedElements({ flatten: true })[0] as HTMLElement | undefined;
    if (next === this.slottedTrigger) return;
    this.slottedTrigger = next;
    // The same for target can gain or lose the slot's delegated click and key listeners.
    this.syncInteractionTrigger(true);
  }
  private onTriggerClick = (): void => {
    if (this.virtualAnchor) return;
    this.syncTriggerA11y();
    if (this.isManualTrigger) return;
    this.cancelPendingTransition();
    if (this.isHoverCard) {
      // A preview never pins: the click belongs to the owner (navigation, selection) and simply
      // dismisses the card, leaving focus wherever the click put it.
      if (this.open) void this.hide({ focusTrigger: false });
      return;
    }
    if (this.opensOn('click') && !this.opensOn('hover') && !this.opensOn('focus')) {
      if (this.open) void this.hide();
      else void this.show();
      return;
    }
    // Transient modes: a click PINS the surface rather than toggling it, so a user who has found
    // the content they wanted can stop holding the pointer still. The next click releases it.
    if (this.open && this.pinned) {
      void this.hide();
      return;
    }
    if (!this.open) {
      this.openedByInteraction = false;
      void this.show();
    }
    // Opening commits synchronously after its preflight. A veto or disabled surface must not
    // leave a pin behind for a later hover/focus reveal.
    this.pinned = this.open;
  };

  private onTriggerPointerEnter = (): void => {
    if (!this.opensOn('hover')) return;
    this.requestDelayedTransition(true);
  };

  private onTriggerPointerLeave = (event: MouseEvent): void => {
    if (!this.opensOn('hover')) return;
    this.requestInteractionClose(event.relatedTarget);
  };

  private onPopupPointerEnter = (): void => {
    if (!this.opensOn('hover') || !this.open) return;
    this.cancelPendingTransition();
  };

  private onPopupPointerLeave = (event: MouseEvent): void => {
    if (!this.opensOn('hover')) return;
    this.requestInteractionClose(event.relatedTarget);
  };

  private onSurfaceFocusIn = (event: FocusEvent): void => {
    if (!this.opensOn('focus') || this.suppressTriggerFocusOpen) return;
    // Focus that arrives on the trigger opens (or holds) the surface only when it is keyboard
    // focus. While closed, host `focusin` can only come from the trigger (popup content is
    // hidden); while open, focus inside the surface's own content keeps its retention effect.
    const onTrigger =
      !this.open || (this.triggerElement != null && event.composedPath().includes(this.triggerElement));
    if (onTrigger && !isKeyboardFocusEvent(event)) return;
    this.requestDelayedTransition(true);
  };

  private onSurfaceFocusOut = (event: FocusEvent): void => {
    const hover = this.opensOn('hover');
    const popup = hover ? this.renderRoot.querySelector('[part~="popup"]') : null;
    // Hover-only surfaces retain focus inside the popup after pointer exit. When that focus
    // leaves, reconsider the close, while allowing a pointer still on the surface to retain it.
    const leavingHoverContent = this.openedByInteraction && popup && event.composedPath().includes(popup);
    if (!this.opensOn('focus') && !leavingHoverContent) return;
    if (hover && (isHovered(popup) || isHovered(this.triggerElement))) return;
    this.requestInteractionClose(event.relatedTarget);
  };

  /** The shared "the interaction that was holding this open has ended" path. Retention beats
   *  closing: a pinned surface, a pointer/focus target still inside the trigger or the popup, and
   *  focus resting anywhere within the surface each keep it open. */
  private requestInteractionClose(next: EventTarget | null): void {
    if (this.pinned) return;
    if (this.isWithinPopoverSurface(next)) return;
    if (this.hasFocusWithinSurface()) return;
    this.requestDelayedTransition(false);
  }

  /** Whether `target` is the trigger, the popup, or anything inside either -- across slots and the
   *  shadow boundary, which a plain `contains()` cannot see. */
  private isWithinPopoverSurface(target: EventTarget | null): boolean {
    if (target === null || (target as Node).nodeType !== 1) return false;
    const element = target as Element;
    if (composedContains(this, element)) return true;
    const popup = this.renderRoot?.querySelector<HTMLElement>('[part~="popup"]');
    if (popup && composedContains(popup, element)) return true;
    return this.triggerElement != null && composedContains(this.triggerElement, element);
  }

  /**
   * Whether focus is resting somewhere that should keep a transient surface open.
   *
   * The TRIGGER is deliberately excluded. Focus lands there routinely without the user asking --
   * a click that pinned the surface, and every close path that restores focus to it -- so counting
   * it as retention would leave a `hover` popover that can never close once it has been clicked.
   * Only focus inside the popup (or the host's own slotted content) is a reason to stay.
   */
  private hasFocusWithinSurface(): boolean {
    // The document reports only the outermost shadow host when focus sits inside a shadow root.
    const active = deepActiveElementIn(this.ownerDocument);
    if (active === null) return false;
    if (this.triggerElement && composedContains(this.triggerElement, active)) return false;
    return this.isWithinPopoverSurface(active);
  }

  /**
   * Runs `show()`/`hide()` after the matching delay, replacing whatever was already pending.
   *
   * `deferImmediate` keeps a zero (or negative) delay off the *current* task instead of committing
   * inline. Every interaction path wants the inline commit -- a zero-delay hover must open in the
   * same turn the pointer arrived. The one caller that must not is `updated()`'s delay re-arm:
   * committing there writes `open` from inside an update, which is the Lit change-in-update the
   * combobox's own `refreshQueued` branch exists to avoid.
   */
  private requestDelayedTransition(next: boolean, deferImmediate = false): void {
    this.cancelPendingTransition();
    if (next && (this.open || !this.canOpen)) return;
    const commit = (): void => {
      if (next) {
        if (this.open || !this.canOpen) return;
        this.openedByInteraction = true;
        void this.show();
        if (!this.open) this.openedByInteraction = false;
      } else {
        // The user has already moved the pointer or focus away. Do not send focus back.
        void this.hide({ focusTrigger: false });
      }
    };
    const delay = Math.max(
      0,
      finiteDuration(next ? this.showDelay : this.hideDelay, DEFAULT_TRIGGER_DELAY),
    );
    const view = this.ownerDocument.defaultView;
    if (!view || (delay <= 0 && !deferImmediate)) {
      commit();
      return;
    }
    this.delayTimer.schedule(view, delay, next ? 'show' : 'hide', commit);
  }

  private cancelPendingTransition(): void {
    this.delayTimer.cancel();
  }

  /** Whether `trigger` needs its OWN focus listeners. `focusin`/`focusout` bubble, so a trigger
   *  that sits inside this host (the slotted shape) already reaches the host-level pair bound in
   *  `connectedCallback()`; a `for` target lives outside the host entirely and would otherwise
   *  never deliver a focus event to this popover at all. Binding both would double-fire the
   *  handler, so the containment test -- not just `!== slottedTrigger` -- decides. */
  private triggerNeedsOwnFocusListeners(trigger: HTMLElement): boolean {
    return !composedContains(this, trigger);
  }

  private bindTriggerInteractions(trigger: HTMLElement): void {
    trigger.addEventListener('mouseenter', this.onTriggerPointerEnter);
    trigger.addEventListener('mouseleave', this.onTriggerPointerLeave);
    if (!this.triggerNeedsOwnFocusListeners(trigger)) return;
    trigger.addEventListener('focusin', this.onSurfaceFocusIn);
    trigger.addEventListener('focusout', this.onSurfaceFocusOut);
  }

  private unbindTriggerInteractions(trigger: HTMLElement): void {
    trigger.removeEventListener('mouseenter', this.onTriggerPointerEnter);
    trigger.removeEventListener('mouseleave', this.onTriggerPointerLeave);
    // Unconditionally removed: the trigger may have been reparented into or out of this host since
    // it was bound, and removing a listener that was never added is a no-op.
    trigger.removeEventListener('focusin', this.onSurfaceFocusIn);
    trigger.removeEventListener('focusout', this.onSurfaceFocusOut);
  }
  private onPopupClick = (event: MouseEvent): void => {
    if (event.defaultPrevented) return;
    const path = event.composedPath();
    const hostIndex = path.indexOf(this);
    if (hostIndex < 0) return;
    const closeAction = findDeclarativeAction(path, 'data-popover', hostIndex, (value) => value === 'close');
    if (!closeAction) return;
    // The closest owning surface consumes the declarative action even when its own hide is vetoed;
    // an ancestor popover must never interpret the same activation as its close request.
    event.stopPropagation();
    if (isDeclarativeActionInert(closeAction)) return;
    void this.hide();
  };
  private onDocumentPointer = (event: PointerEvent): void => {
    if (!this.overlayHandle?.isTopmost()) return;
    if (!this.isInsideLightDismissBoundary(event.composedPath())) void this.hide();
  };

  private startLightDismiss(): void {
    this.outsidePress.bind();
  }

  private stopLightDismiss(): void {
    this.outsidePress.unbind();
  }

  private observeHostId(): void {
    const ownerDocument = this.ownerDocument;
    if (this.hostIdObserver && this.hostIdObserverDocument === ownerDocument) return;
    this.resetHostIdObserver();
    const MutationObserverCtor = ownerDocument.defaultView?.MutationObserver;
    if (!MutationObserverCtor || !this.isConnected) return;
    const generation = this.hostIdObserverGeneration;
    const observer = new MutationObserverCtor(() => {
      if (
        this.hostIdObserver !== observer ||
        this.hostIdObserverDocument !== ownerDocument ||
        this.hostIdObserverGeneration !== generation ||
        !this.isConnected ||
        this.ownerDocument !== ownerDocument
      ) {
        return;
      }
      if (!this.id) this.id = this.generatedHostId;
      this.syncTriggerA11y();
    });
    this.hostIdObserver = observer;
    this.hostIdObserverDocument = ownerDocument;
    observer.observe(this, { attributes: true, attributeFilter: ['id'] });
  }

  private resetHostIdObserver(): void {
    this.hostIdObserverGeneration += 1;
    this.hostIdObserver?.disconnect();
    this.hostIdObserver = undefined;
    this.hostIdObserverDocument = undefined;
  }

  private setOpen(next: boolean): void {
    if (this._open === next) return;
    const old = this._open;
    this.openingFocus = next ? captureFocusContinuity(this) : undefined;
    this._open = next;
    this.syncGroupMembership();
    setCustomState(this.popoverInternals, 'open', next);
    this.requestUpdate('open', old);
  }

  /** A vetoed transition must leave the reflected attribute agreeing with the property; Lit only
   *  reflects properties it saw change. */
  private syncOpenAttribute(): void {
    this.toggleAttribute('open', this._open);
  }

  /** Open the popover. Emits `lr-show` first — vetoing it leaves the popover closed — and
   *  `lr-after-show` once the popup's transition has finished.
   *
   *  `options.returnFocusTo` names where Escape, light dismiss and `hide()` return focus for this
   *  opening only -- for a popover opened by code next to an element (`anchor` plus
   *  `trigger="manual"`) that has no interaction owner. It writes no ARIA on that element, wins
   *  over the `returnFocusTo` property and is forgotten once the popover closes, so a later bare
   *  `show()` falls back to the property or the default. Passed while already open, it re-targets
   *  the pending close. Omitted or `null`, nothing changes. */
  show(options?: { returnFocusTo?: FocusReturnTarget | null | undefined }): Promise<void> {
    const returnFocusTo = options?.returnFocusTo ?? undefined;
    if (!this.canOpen) return Promise.resolve();
    if (this.open) {
      if (returnFocusTo) {
        this.callReturnFocusTo = returnFocusTo;
        this.updatePopoverRestoreFocusTarget();
      }
      return Promise.resolve();
    }
    if (!returnFocusTo) return this.disclosure.show(() => !this.closePopoverPeers());
    const previous = this.callReturnFocusTo;
    this.callReturnFocusTo = returnFocusTo;
    const opening = this.disclosure.show(() => !this.closePopoverPeers());
    if (!this.open) this.callReturnFocusTo = previous;
    return opening;
  }

  /** Programmatically close the popover and return focus to its trigger by default, matching
   *  Escape, light dismiss, and a bare `el.open = false`. Pass `{ focusTrigger: false }` to opt
   *  out and leave focus where it is. An explicit `returnFocusTo` (per-call `show()`/`showAt()`
   *  option, then the property) replaces the trigger as the target; virtual anchors without one
   *  return focus nowhere.
   *  Emits `lr-hide` first — vetoing it leaves the popover open — then `lr-after-hide`. */
  hide(options?: { focusTrigger?: boolean | undefined }): Promise<void> {
    return this.disclosure.hide(() => this.prepareClose(options));
  }

  private hasPopoverAncestor(peer: Element): boolean {
    const trigger = this.triggerElement ?? this.resolveInteractionTrigger();
    return composedContains(peer, this) || (trigger !== undefined && composedContains(peer, trigger));
  }

  private popoverPeers(): LyraPopover[] {
    if (!this.isConnected) return [];
    if (this.group) {
      return Array.from(groupedPopovers.get(this.ownerDocument) ?? [])
        .filter(peer => peer.group === this.group);
    }
    if (this.virtualAnchor || this.localName !== tag('popover')) return [];
    const root = this.getRootNode() as Document | ShadowRoot;
    return Array.from(root.querySelectorAll<LyraPopover>(tag('popover')))
      .filter(peer => !peer.group && !peer.virtualAnchor);
  }

  /** A veto leaves the newcomer closed. Keep an enclosing peer open for nested surfaces. */
  private closePopoverPeers(): boolean {
    const owner = this.ownerDocument;
    const wasConnected = this.isConnected;
    const group = this.group;
    for (const peer of this.popoverPeers()) {
      if (peer === this || !peer.open || peer.group !== group || peer.ownerDocument !== owner || !peer.isConnected) continue;
      if (this.hasPopoverAncestor(peer)) continue;
      void peer.hide({ focusTrigger: false });
      if (peer.open || (wasConnected && !this.isConnected) || this.ownerDocument !== owner || this.group !== group) return false;
    }
    return true;
  }

  /** Reconciles initially open public popovers after connection without inventing a show/hide
   * lifecycle. The most recently connected peer owns the group or ungrouped root. */
  private reconcileInitialPopoverPeers(): void {
    if (!this.isConnected || !this._open) return;
    const peers: LyraPopover[] = [];
    // An ungrouped dropdown or virtual anchor deliberately has no peer candidates.
    let winner: LyraPopover = this;
    for (const peer of this.popoverPeers()) {
      if (!peer.isConnected || !peer._open || !(peer.connectionSequence > 0)) continue;
      peers.push(peer);
      if (peer.connectionSequence > winner.connectionSequence) winner = peer;
    }
    if (winner !== this) {
      if (!winner.hasPopoverAncestor(this)) this.closeForInitialPeerReconciliation();
      return;
    }
    for (const peer of peers) {
      if (peer !== this && !this.hasPopoverAncestor(peer)) peer.closeForInitialPeerReconciliation();
    }
  }

  /** Structurally retires superseded initial markup. This deliberately skips every lifecycle
   * event and focus restoration because no user-initiated open transition occurred. */
  private closeForInitialPeerReconciliation(): void {
    if (!this._open) return;
    this.disclosure.reset();
    this.invalidatePositioning();
    this.stopLightDismiss();
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = undefined;
    this.positionedAnchor = undefined;
    this.anchorPositioned = false;
    this.popupHidden = true;
    this.callReturnFocusTo = undefined;
    this.setOpen(false);
    this.syncOpenAttribute();
  }

  /** The close half of `hide()` without the veto point, for structural teardown that leaves an
   *  open surface with no live positioning anchor. */
  private forceClose(options?: { focusTrigger?: boolean }): Promise<void> {
    return this.disclosure.forceClose(() => this.prepareClose(options));
  }

  private prepareClose(options?: { focusTrigger?: boolean }): void {
    if (options?.focusTrigger === false) {
      this.overlayHandle?.deactivate({ restoreFocus: false });
      this.overlayHandle = undefined;
    }
    if (!this.anchorPositioned) this.popupHidden = true;
  }

  /**
   * `emit()` pinned to this class's own base event map.
   *
   * `Events` is a type parameter here so `<lr-dropdown>` can widen the map, which leaves
   * `LyraEmitArgs<Events, K>` an unresolved conditional type that no concrete argument list can be
   * checked against. The `Events extends LyraPopoverEventMap` constraint already guarantees these
   * four lifecycle events keep their detail-less shape, so resolve them against the base map.
   */
  private emitCancelableLifecycle(
    name: 'lr-show' | 'lr-hide',
  ): CustomEvent<null> {
    return (this as LyraPopover<LyraPopoverEventMap>).emit(name, null, { cancelable: true });
  }

  private emitSettledLifecycle(
    name: 'lr-after-show' | 'lr-after-hide',
  ): CustomEvent<null> {
    return (this as LyraPopover<LyraPopoverEventMap>).emit(name);
  }

  private readonly disclosure = new AnchoredDisclosureController({
    host: this,
    isOpen: () => this._open,
    setOpen: value => this.setOpen(value),
    emit: name => name === 'lr-show' || name === 'lr-hide'
      ? this.emitCancelableLifecycle(name).defaultPrevented
      : this.emitSettledLifecycle(name).defaultPrevented,
    popup: () => this.renderRoot.querySelector<HTMLElement>('[part~="popup"]'),
    readyToShow: async isCurrent => {
      const positioned = await waitForDeferredPlacement(() => this.cleanup);
      return isCurrent() && this.open && positioned && this.anchorPositioned;
    },
    animate: (showing, popup) => {
      const offset = 'translateY(var(--lr-size-neg-0-25rem))';
      return animateRegistered(this, popup, `${this.animationNamespace}.${showing ? 'show' : 'hide'}`, this.effectiveDirection, {
        keyframes: showing
          ? [{ opacity: 0, transform: offset }, { opacity: 1, transform: 'translateY(0)' }]
          : [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: offset }],
        durationProperties: this.animationDurationProperties(showing),
        easingProperties: ['--lr-easing-standard'],
      });
    },
    afterHide: () => { this.popupHidden = true; },
  });

  override render(): TemplateResult {
    const popupRole = this.popupSurfaceRole;
    // Bound flush: the host often has no white-space of its own, so indentation between these tags
    // would render as blank lines under an inherited `pre` or `pre-wrap`.
    return html`<span part="trigger" @click=${this.onTriggerClick} @keydown=${this.onTriggerKeyDown}
        ><slot name="trigger" @slotchange=${this.onTriggerSlotChange}></slot
      ></span>${this.rendersHoverBridge
        ? html`<span part="hover-bridge" aria-hidden="true"></span>`
        : nothing}<div id=${this.popupId} part=${this.popupPartNames} role=${popupRole ?? nothing}
        aria-label=${popupRole ? this.effectivePopupLabel : nothing}
        ?hidden=${this.popupHidden}
        ?inert=${this.popupHidden || !this.open || !this.anchorPositioned}
        ?data-hidden=${!this.open || !this.anchorPositioned} ?data-has-arrow=${this.rendersArrow}
        @mouseenter=${this.onPopupPointerEnter} @mouseleave=${this.onPopupPointerLeave}
        ?data-closable=${this.closable} @click=${this.onPopupClick}
        ><span class="glass-scroll-layer" aria-hidden="true"></span
        >${this.closable ? html`<button type="button" part="close-button"
          role=${popupRole === 'menu' ? 'menuitem' : nothing}
          aria-label=${this.localize('close')} @click=${() => { void this.hide(); }}>${closeIcon()}</button>` : nothing}<div
          part=${this.contentPartNames}>${this.renderPopupContent()}</div
        >${this.rendersArrow
          ? html`<span part=${this.arrowPartNames + ' arrow-' + this.resolvedSide}></span>`
          : nothing}</div>`;
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-popover': LyraPopover; } }
