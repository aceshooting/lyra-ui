import { AnchoredDisclosureController } from './anchored-disclosure-controller.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import {
  html,
  nothing,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { live } from 'lit/directives/live.js';
import { property, query, state } from 'lit/decorators.js';
import type { Placement } from '@floating-ui/dom';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { flattenedParentElement } from '../../../internal/composed-tree.js';
import { isConnectedOf, ownerDocumentOf, safeNodeType } from '../../../internal/safe-dom-read.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import {
  acquireAriaOwnership,
  type AriaOwnershipLease,
} from '../../../internal/aria-ownership.js';
import { closeIcon } from '../../../internal/icons.js';
import type {
  PlaceStrategy,
  PlaceSync,
  VirtualAnchor,
} from '../../../internal/positioner.js';
import {
  PositioningStrategyState,
  positioningStrategyConverter,
  resolveEffectivePositioningStrategy,
} from '../../../internal/positioning-strategy.js';
import {
  deferredPlaceReady,
  isAnchoredOverlayRuntimeReady,
  syncTopLayerRelease,
  topLayerPlacement,
  waitForDeferredPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { OwnerAnimationFrameWaiter } from '../../../internal/owner-animation-frame.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { virtualAnchorFromRect } from '../../../internal/positioner-geometry.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { captureOpeningFocus } from '../../../internal/active-element.js';
import {
  declaredDefaultConverter,
  omittedEmptyStringConverter,
  blankNumberConverter,
} from '../../../internal/converters.js';
import {
  activateNonmodalOverlay,
  type NonmodalOverlayActivationOptions,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import type { FocusReturnTarget } from '../../../internal/deferred-focus-return.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { animateRegistered } from '../../../internal/registered-animation.js';
import { applyOverlayArrow, type LyraArrowPlacement } from '../../../internal/overlay-arrow.js';
import {
  liveVirtualElement,
  isHovered,
  normalizeVirtualRect,
  overlayRestoreFocusTarget,
  OverlayAnchorIdentity,
  resolveOverlayAnchor,
  resolveOverlayAccessibleTrigger,
  resolveOverlayInteractionTrigger,
  type OverlayVirtualRect,
} from '../../../internal/overlay-shared.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import {
  normalizeTriggerList,
  POPUP_ROLE,
  PopoverInteractionController,
  type LyraPopoverTrigger,
  type LyraPopupRole,
} from './popover-interactions.js';
import { PopoverPeerController } from './popover-peers.js';
import { OverlayTriggerObserver, supportsTriggerExpansion } from '../../../internal/overlay-trigger-a11y.js';
import {
  computeArrowTipAllowance,
  hasPendingContentUpdates,
  waitForPendingContentUpdates,
} from './overlay-positioning.js';
import { styles } from './overlay.styles.js';
import { glassPopoverStyles } from './popover-glass.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_close, LYRA_DEFAULT_menuLabel, LYRA_DEFAULT_popover } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Default anchor-offset distance (px), passed to Floating UI's `offset()` middleware. */
const DEFAULT_DISTANCE = 8;

export type {
  LyraArrowPlacement,
  LyraPopoverTrigger,
  LyraPopupRole,
  OverlayVirtualRect,
  PlaceStrategy,
};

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
 * without giving it an id; re-pointing it at an element that the pointer is already over or that has
 * keyboard focus starts the `showDelay` timer, and an open card moves to the new owner without closing.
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
 * transition has finished; `hide()` emits `lr-hide` (cancelable unless disabled) then
 * `lr-after-hide`. Assigning `open` runs the same sequence, so the property, the reflected
 * attribute and the two methods can never disagree. Markup that renders open from the start emits nothing.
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
 *   dismiss, `hide()`, `open = false`). Conditionally cancelable: `preventDefault()` keeps it open,
 *   unless the popover is disabled.
 * @event lr-after-hide - The popover is closed and its transition has finished.
 * @method show - `show(options?: { returnFocusTo?: FocusReturnTarget | null }): Promise<void>` —
 *   programmatically open and resolve after `lr-after-show`. `options.returnFocusTo` sets where
 *   Escape, light dismiss and `hide()` return focus for this opening only, without writing ARIA on
 *   that element; it wins over the `returnFocusTo` property and is cleared on close.
 * @method hide - `hide(options?: { focusTrigger?: boolean }): Promise<void>` — programmatically
 *   close and resolve after `lr-after-hide`. Focus returns to an explicit `returnFocusTo`, else the
 *   slotted/`for` interaction owner, matching Escape, light dismiss, and `el.open = false`; pass
 *   `focusTrigger: false` to preserve the current focus instead.
 * @method getPopupRect - `getPopupRect(): DOMRect | null` — returns the bounding rectangle of the
 *   visible positioned popup surface, or `null` while closed, hidden, or before initial placement.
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
 * @cssprop [--lr-overlay-color=inherit] - Shared floating-surface text colour on the popup.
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
 * @cssprop --lr-icon-button-bg - Resting background of the closable close button.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the closable close button.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the closable close button.
 * @cssprop --lr-icon-button-border - Resting border of the closable close button.
 * @cssprop --lr-icon-button-active-border - Pressed border of the closable close button.
 * @cssprop --lr-icon-button-hover-border - Hover border of the closable close button.
 * @cssprop --lr-icon-button-color - Resting foreground of the closable close button.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the closable close button.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the closable close button.
 * @cssprop --lr-icon-button-radius - Corner radius of the closable close button.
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

  static override get observedAttributes(): string[] {
    return [...new Set([...super.observedAttributes, 'id'])];
  }

  constructor() {
    super();
    new GlassScrollLayer(this, '[part~="popup"]', () => this.open);
  }
  static override styles = [LyraElement.styles, styles, glassPopoverStyles];
  /** Shows a localized close action above the content. */
  @property({ type: Boolean, reflect: true }) closable = false;

  private _group = '';
  /** Named document-wide dismissal group shared by popovers and dropdowns. An empty name uses
   * the component's ordinary peer behavior. Changing the name applies to subsequent openings.
   * @default ''
   */
  @property({ reflect: true })
  get group(): string { return this._group; }
  set group(value: string) {
    this._group = typeof value === 'string' ? value.trim() : '';
    this.peers.syncMembership();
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
    if (this.disclosure.handleOpenWrite(normalized, this.hasUpdated)) return;
    if (normalized) void this.show();
    else void this.hide();
  }
  /** Preferred side and alignment of the popup relative to its anchor; flips when space is short and mirrors under RTL. Defaults to `top`. */
  @property({ reflect: true, converter: declaredDefaultConverter('top') })
  placement: Placement = 'top';
  private readonly strategy = new PositioningStrategyState(this, this.defaultPositioningStrategy);
  /**
   * CSS positioning scheme the popup is laid out with (`fixed` or `absolute`). Changes apply live
   * while open; `--lr-positioning-strategy` applies ahead of the default when unset.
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
   * paints above every page layer whatever the stacking contexts around it.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  private placedTopLayer?: boolean;
  /** Anchor-offset distance (px) passed to Floating UI's `offset()` middleware. */
  @property({ converter: blankNumberConverter(8) }) distance = 8;
  /** Offset along the anchor's edge, in pixels — Floating UI's cross-axis offset. */
  @property({ converter: blankNumberConverter(0) }) skidding = 0;
  private _for = '';
  /** Id of an element elsewhere in this popover's own root used as anchor and fallback trigger. */
  @property({ reflect: true, converter: omittedEmptyStringConverter })
  get for(): string {
    return this._for;
  }
  set for(next: string | null) {
    this._for = next ?? '';
  }
  /** Element-reference counterpart of `for`, for an owner without an id or outside this popover's root. */
  @property({ attribute: false }) forElement: HTMLElement | null = null;
  /** Positioning-only element anchor. */
  @property({ attribute: false }) anchor: Element | null = null;
  /** Positioning-only virtual element with `getBoundingClientRect()` and optional `contextElement`. */
  @property({ attribute: false }) virtualElement: LyraPopoverVirtualElement | null = null;
  /** Additional light-dismiss containment while using a DOM anchor.
   * @default null */
  @property({ attribute: false }) interactionBoundary: Element | null = null;
  /** Persistent focus-return target for Escape, light dismiss and `hide()`.
   * @default null */
  @property({ attribute: false }) returnFocusTo: FocusReturnTarget | null = null;
  /** Suppresses the arrow that points at the anchor, wherever it would otherwise render. */
  @property({ type: Boolean, attribute: 'without-arrow', reflect: true }) withoutArrow = false;
  /** Where the arrow sits along the popup's edge. `anchor` tracks the anchor's centre. */
  @property({ attribute: 'arrow-placement', converter: declaredDefaultConverter('anchor') })
  arrowPlacement: LyraArrowPlacement = 'anchor';
  /** Keeps the arrow this far from the popup's corners, in pixels. */
  @property({ converter: blankNumberConverter(0), attribute: 'arrow-padding' }) arrowPadding = 0;
  /** Lays the trigger out at full width: the host becomes a block box and the `trigger` part and
   *  the slotted trigger element stretch to the host's inline size. */
  @property({ type: Boolean, attribute: 'full-width-trigger', reflect: true }) fullWidthTrigger = false;
  private _trigger = 'click';
  /** Space-separated list of interactions that open the popover (`click`, `hover`, `focus`, `manual`, `hover-card`).
   * @type {string}
   * @default 'click' */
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
  private get triggerKeywords(): string[] {
    return this._trigger.split(' ');
  }
  protected get isManualTrigger(): boolean {
    return this.triggerKeywords.includes('manual');
  }
  protected get isHoverCard(): boolean {
    return !this.isManualTrigger && this.triggerKeywords.includes('hover-card');
  }
  protected opensOn(keyword: LyraPopoverTrigger): boolean {
    if (this.isHoverCard) return keyword === 'hover' || keyword === 'focus';
    return !this.isManualTrigger && this.triggerKeywords.includes(keyword);
  }
  /** Delay (ms) between a `hover`/`focus` interaction and the popover opening.
   * @default 0 */
  // numeric-guard-exempt: PopoverInteractionController.requestDelayedTransition() in popover-interactions.ts guards showDelay through finiteDuration().
  @property({ converter: blankNumberConverter(0), attribute: 'show-delay' }) showDelay = 0;
  /** Delay (ms) between the interaction ending and the popover closing again.
   * @default 0 */
  // numeric-guard-exempt: PopoverInteractionController.requestDelayedTransition() in popover-interactions.ts guards hideDelay through finiteDuration().
  @property({ converter: blankNumberConverter(0), attribute: 'hide-delay' }) hideDelay = 0;
  /** Renders an invisible `[part='hover-bridge']` quad spanning the `distance` gap while a `hover` popover is open.
   * @default false */
  @property({ type: Boolean, attribute: 'hover-bridge', reflect: true }) hoverBridge = false;
  /** Accessible name for the semantic popup. An authored host `aria-label` wins by presence. */
  @property({ attribute: 'aria-label', converter: declaredDefaultConverter('') }) accessibleLabel = '';
  private _popupRole: LyraPopupRole = 'dialog';
  /** Semantic role used by the popup (`dialog`, `menu`, or `none`).
   * @default 'dialog' */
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
  /** Prevents opening the popover and closes an already-open popover while set.
   * @default false */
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
    if (normalized) this.interactions.cancelPendingTransition();
    if (normalized && this.open) {
      if (this.hasUpdated) void this.hide({ focusTrigger: this.interactions.hasFocusWithinPopup() });
      else this.open = false;
    }
  }
  private triggerElement?: HTMLElement;
  /** A reconnect to the same trigger is no change of owner. */
  private triggerBeforeDisconnect?: HTMLElement;
  private slottedTrigger?: HTMLElement;
  @query('slot[name="trigger"]') private triggerSlotElement?: HTMLSlotElement;
  protected get openedByInteraction(): boolean {
    return this.interactions.openedByInteraction;
  }
  protected set openedByInteraction(value: boolean) {
    this.interactions.openedByInteraction = value;
  }
  /** Only the arrow shows the side, so only an arrow renders when it changes. */
  private resolvedSide: 'top' | 'bottom' | 'left' | 'right' = 'top';
  private _resolvedPlacement: Placement | null = null;
  private _anchorPositioned = false;
  /** True when the current open will place within the same turn's microtask queue (runtime
   *  loaded, no reveal frame or pending child updates, not top-layer), so `[data-hidden]` stays
   *  opacity-only without toggling inherited `visibility`, `pointer-events`, or `inert`. */
  private sameTurnPlacement = false;
  /** Applied to the popup directly: placing it needs no render of the host. */
  private get anchorPositioned(): boolean { return this._anchorPositioned; }
  private set anchorPositioned(next: boolean) {
    if (this._anchorPositioned === next) return;
    this._anchorPositioned = next;
    if (next) this.sameTurnPlacement = false;
    const popup = this.renderRoot?.querySelector('[part~="popup"]');
    popup?.toggleAttribute('inert', this.popupHidden || !this.open || (!next && !this.sameTurnPlacement));
    popup?.toggleAttribute('data-hidden', !this.open || !next);
    popup?.toggleAttribute('data-placing', this.open && !next && this.sameTurnPlacement);
  }
  @state() private popupHidden = true;
  private disconnecting = false;
  private reconnectedWhileDisconnecting = false;
  private positionedAnchor?: Element | VirtualAnchor;
  private positioningDirection?: 'ltr' | 'rtl';
  private pendingPositioningStrategy?: PlaceStrategy;
  private directionChanged = false;
  private readonly anchorIdentity = new OverlayAnchorIdentity();
  private accessibleTriggerAria?: AriaOwnershipLease;
  private readonly triggerObserver = new OverlayTriggerObserver(this, 'popover', () => {
    this.syncTriggerA11y();
  });
  private virtualAnchor?: VirtualAnchor;
  private callReturnFocusTo?: FocusReturnTarget;
  private virtualInteractionBoundary?: Element;
  private cleanup?: DeferredOperationHandle;
  private readonly transientRevealFrame = new OwnerAnimationFrameWaiter(this);
  private positioningGeneration = 0;
  private overlayHandle?: OverlayHandle;
  private pendingRestoreFocus?: boolean;
  private readonly generatedHostId = nextId('popover');
  private readonly popupId = nextId('popover-popup');
  private readonly popoverInternals = attachInternalsSafely(this);

  private readonly peers = new PopoverPeerController(this, {
    group: () => this._group,
    open: () => this._open,
    hasVirtualAnchor: () => this.virtualAnchor !== undefined,
    resolveInteractionTrigger: () => this.triggerElement ?? this.resolveInteractionTrigger(),
    hide: (options) => this.hide(options),
    closeForInitialReconciliation: () => this.closeForInitialPeerReconciliation(),
  });

  private readonly interactions = new PopoverInteractionController(this, {
    open: () => this.open,
    canOpen: () => this.canOpen,
    showDelay: () => this.showDelay,
    hideDelay: () => this.hideDelay,
    hasVirtualAnchor: () => this.virtualAnchor !== undefined,
    isManualTrigger: () => this.isManualTrigger,
    isHoverCard: () => this.isHoverCard,
    isTopmostOverlay: () => this.overlayHandle?.isTopmost() === true,
    popupElement: () => this.renderRoot?.querySelector<HTMLElement>('[part~="popup"]') ?? null,
    triggerElement: () => this.triggerElement,
    opensOn: (keyword) => this.opensOn(keyword),
    isInsideLightDismissBoundary: (path) => this.isInsideLightDismissBoundary(path),
    syncTriggerA11y: () => this.syncTriggerA11y(),
    onExternalTriggerKeyDown: (event) => this.onTriggerKeyDown(event),
    requesting: () => this.disclosure.requesting,
    show: () => this.show(),
    hide: (options) => this.hide(options),
  });

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    super.attributeChangedCallback(name, oldValue, newValue);
    if (name === 'id' && oldValue !== newValue && this.isConnected) {
      if (!this.id) {
        this.id = this.generatedHostId;
        return;
      }
      this.syncTriggerA11y();
    }
  }

  /**
   * The Floating UI placement the open popup actually settled on after flipping and RTL mirroring,
   * or `null` while closed or before initial placement completes.
   */
  get resolvedPlacement(): Placement | null {
    return this.open && this.anchorPositioned ? this._resolvedPlacement : null;
  }

  /**
   * Returns the bounding rectangle of the visible positioned popup surface (`[part~="popup"]`),
   * or `null` while closed, hidden, or before initial placement completes.
   */
  getPopupRect(): DOMRect | null {
    if (!this.open || this.popupHidden || !this.anchorPositioned) return null;
    const popup = this.renderRoot?.querySelector<HTMLElement>('[part~="popup"]');
    return popup ? popup.getBoundingClientRect() : null;
  }

  protected get defaultDistance(): number {
    return DEFAULT_DISTANCE;
  }

  protected get defaultPositioningStrategy(): PlaceStrategy {
    return 'fixed';
  }

  protected get resolvedPositioningStrategy(): PlaceStrategy {
    return resolveEffectivePositioningStrategy(
      this,
      this.strategy.authored,
      this.defaultPositioningStrategy,
    );
  }

  protected get positioningSync(): PlaceSync | undefined {
    return undefined;
  }

  protected get animationNamespace(): string {
    return 'popover';
  }
  protected animationDurationProperties(showing: boolean): readonly string[] {
    return [showing ? '--show-duration' : '--hide-duration', '--lr-duration-fast'];
  }

  protected get popupPartNames(): string {
    return 'popup dialog popup__popup';
  }
  protected get contentPartNames(): string {
    return 'content body';
  }

  protected get triggerPopupRole(): LyraPopupRole {
    return this.popupRole;
  }

  protected get popupSurfaceRole(): LyraPopupRole | undefined {
    return this.popupRole === 'none' ? undefined : this.popupRole;
  }

  protected get effectivePopupLabel(): string {
    return hostAriaLabel(this) ?? normalizeLabel(this.accessibleLabel) ??
      this.localize(this.triggerPopupRole === 'menu' ? 'menuLabel' : 'popover');
  }

  protected get rendersArrow(): boolean {
    return !this.withoutArrow;
  }

  protected get arrowPartNames(): string {
    return 'arrow popup__arrow';
  }

  protected get rendersHoverBridge(): boolean {
    return this.hoverBridge && this.opensOn('hover') && this.open;
  }

  protected get canOpen(): boolean {
    return !this.disabled;
  }

  protected renderPopupContent(): unknown {
    return html`<slot></slot>`;
  }

  protected onTriggerKeyDown(_event: KeyboardEvent): void {}

  protected isInsideLightDismissBoundary(path: EventTarget[]): boolean {
    const boundary = this.virtualAnchor ? this.virtualInteractionBoundary : this.interactionBoundary;
    return path.includes(this)
      || (this.triggerElement != null && path.includes(this.triggerElement))
      || (boundary != null && isConnectedOf(boundary)
        && ownerDocumentOf(boundary) === this.ownerDocument && path.includes(boundary));
  }

  protected onPopupPositioned(): void {
    // Hover and keyboard-focus reveals preserve the current focus and caret.
    if (this.openedByInteraction) return;
    this.overlayHandle?.focusAutofocus();
  }

  private get isDirectionSensitive(): boolean {
    return (
      (this.placement !== 'top' && this.placement !== 'bottom') ||
      // Skidding runs along the text direction, so a centered popup moves with it as well.
      finiteNumber(this.skidding, 0) !== 0 ||
      (this.rendersArrow && (this.arrowPlacement === 'start' || this.arrowPlacement === 'end'))
    );
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // A group assigned before definition becomes available only in the first update.
    if (!this.hasUpdated && this.open) this.seedFirstRenderState(() => this.peers.reconcileInitialPeers());
    // Resolving inherited CSS direction can flush layout. Read it only when the popup is open and
    // its placement or arrow alignment actually depends on direction.
    if (this.open && this.isDirectionSensitive) {
      const direction = this.effectiveDirection;
      this.directionChanged = direction !== this.positioningDirection;
      this.positioningDirection = direction;
    } else {
      this.directionChanged = false;
    }
    const lostVirtualElement = changed.has('virtualElement') &&
      liveVirtualElement(changed.get('virtualElement') as LyraPopoverVirtualElement | null | undefined) &&
      !liveVirtualElement(this.virtualElement);
    const lostForAnchor =
      (changed.has('for') && Boolean(changed.get('for'))) ||
      (changed.has('forElement') && changed.get('forElement') != null);
    if (
      (this.anchorIdentity.lostAnchorProperty(changed, this.anchor) || lostVirtualElement || lostForAnchor) &&
      this.open && !this.resolveAnchor(this.resolveInteractionTrigger() ?? null)
    ) {
      void this.forceClose({ focusTrigger: false });
    }
    if (changed.has('open') && !this.open) {
      this.sameTurnPlacement = false;
      this.anchorPositioned = false;
      this.pendingPositioningStrategy = undefined;
    }
    if (changed.has('open') && this.open) {
      this.popupHidden = !this.resolveAnchor(this.resolveInteractionTrigger() ?? null);
      this.sameTurnPlacement =
        !this.popupHidden &&
        this.hasUpdated &&
        this.isConnected &&
        !this.openedByInteraction &&
        !this.topLayer &&
        isAnchoredOverlayRuntimeReady() &&
        !hasPendingContentUpdates(this);
    }
    if (changed.has('topLayer') && this.topLayer) this.sameTurnPlacement = false;
    if (changed.has('anchor') || changed.has('virtualElement') || changed.has('for') || changed.has('forElement')) {
      this.anchorPositioned = false;
    }
    // Read cascading --lr-positioning-strategy while the popup subtree is still [hidden] and
    // before `:state(open)` or `render()` mutates styles, so getComputedStyle(this) does not force
    // a style recalc across newly unhidden popup content.
    if (
      this.open &&
      this.isConnected &&
      (this.directionChanged ||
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
        changed.has('popupRole'))
    ) {
      this.pendingPositioningStrategy = this.resolvedPositioningStrategy;
    }
    if (changed.has('open') && this.open && this.hasUpdated && this.isConnected) {
      // Activate the shared overlay entry before `:state(open)` and `render()` dirty styles so
      // `readStackBases()` reads clean styles while preserving Lit update-queue activation order.
      this.updatePopoverRestoreFocusTarget();
    }
    if (changed.has('open')) setCustomState(this.popoverInternals, 'open', this.open);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('trigger')) {
      this.interactions.cancelPendingTransition();
      if (!this.opensOn('hover') && !this.opensOn('focus')) this.interactions.pinned = false;
    }
    if (changed.has('showDelay') && this.interactions.pendingDirection === 'show') {
      this.interactions.requestDelayedTransition(true, true);
    }
    if (changed.has('hideDelay') && this.interactions.pendingDirection === 'hide') {
      this.interactions.requestDelayedTransition(false, true);
    }
    if (changed.has('for') || changed.has('forElement') || changed.has('anchor') || changed.has('open')) {
      this.syncAnchorIdentityObservation();
    }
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
      if (this.open && this.isConnected) {
        this.inUpdated = true;
        try {
          this.positionPopup();
        } finally {
          this.inUpdated = false;
        }
      }
      else if (changed.has('open')) this.invalidatePositioning();
      if (changed.has('open')) {
        if (this.open) {
          if (this.isConnected) {
            this.interactions.startLightDismiss();
            // A popover that closed and opened again before this render still has its overlay.
            this.updatePopoverRestoreFocusTarget();
          }
        } else {
          this.interactions.resetTransientOnClose();
          this.positionedAnchor = undefined;
          this._resolvedPlacement = null;
          this.interactions.stopLightDismiss();
          if (this.overlayHandle !== undefined || this.pendingRestoreFocus !== undefined) {
            this.finishClose();
          }
        }
      }
      if (this.isConnected) this.syncTriggerA11y();
    }
  }

  /** Returns the focus of a closed popover and gives the interactions back to its trigger. */
  private finishClose(): void {
    const restoreFocus = this.pendingRestoreFocus ?? this.interactions.hasFocusWithinPopup();
    this.pendingRestoreFocus = undefined;
    this.interactions.runWithSuppressedFocusOpen(() => {
      this.overlayHandle?.deactivate({ restoreFocus });
      this.overlayHandle = undefined;
      this.syncInteractionTrigger();
    });
  }

  /** Before an opening: a `showAt()` popover that closed but has not rendered since is still wired
   *  without its trigger. */
  private finishVirtualClose(): void {
    if (this.open || !this.isConnected || this.disclosure.requesting) return;
    if (this.resolveInteractionTrigger() !== this.triggerElement) this.finishClose();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    const slot = this.triggerSlotElement;
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => this.collectTriggerFromSlot(s));
    });
  }

  override connectedCallback(): void {
    if (this.disconnecting) {
      this.reconnectedWhileDisconnecting = true;
      return;
    }
    super.connectedCallback();
    this.peers.onConnect();
    this.interactions.bindHostFocus();
    if (this.hasUpdated) this.peers.reconcileInitialPeers();
    this.syncAnchorIdentityObservation();
    if (!this.id) this.id = this.generatedHostId;
    this.syncInteractionTrigger();
    if (this.hasUpdated && this.open) {
      const wasPreviouslyActivated = this.overlayHandle?.isActive() === true;
      this.interactions.startLightDismiss();
      if (wasPreviouslyActivated) this.overlayHandle!.resume();
      else this.activatePopoverOverlay();
      this.popupHidden = !this.resolveAnchor();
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
    this.peers.onDisconnect();
    this.anchorIdentity.stop();
    this.invalidatePositioning();
    this.interactions.stopLightDismiss();
    this.pendingRestoreFocus = undefined;
    this.overlayHandle?.suspend();
    if (this.triggerElement) {
      this.interactions.unbindTrigger(this.triggerElement);
      this.triggerBeforeDisconnect = this.triggerElement;
    }
    this.releaseTriggerA11y();
    this.triggerElement = undefined;
    this.interactions.unbindHostFocus();
    this.interactions.resetTransientOnClose();
    this.virtualInteractionBoundary = undefined;
    this.disclosure.reset();
    this._resolvedPlacement = null;
    this.popupHidden = true;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.peers.onAdopt();
    this.interactions.cancelPendingTransition();
    this.invalidatePositioning();
    this.anchorIdentity.stop();
    this.releaseTriggerA11y();
  }

  private syncAnchorIdentityObservation(): void {
    this.anchorIdentity.stop();
    const forElement = this.forElement ?? undefined;
    const directAnchor = this.open ? (this.anchor ?? forElement) : forElement;
    this.anchorIdentity.observe(this, directAnchor, this.for, () => this.anchor ?? this.forElement, (directAnchorRemoved) => {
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

  private get connectedForElement(): HTMLElement | undefined {
    const element = this.forElement;
    return element && isConnectedOf(element) && ownerDocumentOf(element) === this.ownerDocument ? element : undefined;
  }

  private resolveInteractionTrigger(): HTMLElement | undefined {
    return resolveOverlayInteractionTrigger(
      this, this.virtualAnchor, this.slottedTrigger ?? this.connectedForElement, this.for,
    );
  }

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
      this.syncTriggerA11y();
      return;
    }
    this.interactions.cancelPendingTransition();
    const previous = this.triggerElement;
    if (previous) this.interactions.unbindTrigger(previous);
    this.triggerElement = next;
    const sameOwner = next === this.triggerBeforeDisconnect;
    if (next) this.triggerBeforeDisconnect = undefined;
    this.triggerObserver.disconnectUpgrades();
    if (this.triggerElement) {
      this.interactions.bindTrigger(this.triggerElement, this.triggerElement !== this.slottedTrigger);
    }
    this.syncTriggerA11y();
    if (this.open) {
      const released = previous && next && this.openedByInteraction && !this.interactions.pinned &&
        ![next, this].some(isHovered) &&
        !this.interactions.isWithinPopoverSurface(activeFocusFromHost(this));
      if (released || !this.resolveAnchor()) {
        void this.forceClose({ focusTrigger: false });
        return;
      }
      this.updatePopoverRestoreFocusTarget();
      if (reposition) this.positionPopup();
    } else if (this.isHoverCard && next && next !== previous &&
      (isHovered(next) || (!sameOwner && this.interactions.hasKeyboardFocus(next)))) {
      this.interactions.requestDelayedTransition(true, true);
    }
  }

  private activatePopoverOverlay(): void {
    if (!this.isConnected || this.overlayHandle?.isActive()) return;
    this.overlayHandle = activateNonmodalOverlay({
      host: this,
      panel: () => this.renderRoot.querySelector('[part~="popup"]') as HTMLElement | null,
      onEscape: () => {
        const doc = this.ownerDocument;
        const activeBefore = activeFocusFromHost(this);
        const path: Element[] = [];
        for (let node = activeBefore; node; node = flattenedParentElement(node)) path.push(node);
        const popup = this.renderRoot.querySelector('[part~="popup"]');
        // Focus inside the trigger is where it belongs, unless the application names another target.
        const staysOnTrigger = this.triggerElement !== undefined && path.includes(this.triggerElement) &&
          (this.callReturnFocusTo ?? this.returnFocusTo) == null;
        const insideBoundary =
          !staysOnTrigger && !(popup && path.includes(popup)) &&
          (this.isInsideLightDismissBoundary(path) || path.includes(this.anchor as Element));
        const target = this.restoreFocusTarget();
        void this.hide({ focusTrigger: true });
        // When Escape dismissed a popover while focus sat on its own external anchor or boundary
        // (not inside the host), return focus to the trigger unless a close listener moved focus.
        if (insideBoundary && !this.open && activeFocusFromHost(this) === activeBefore) {
          const resolved = typeof target === 'function' ? target() : target;
          if (resolved && isConnectedOf(resolved) && ownerDocumentOf(resolved) === doc) {
            this.interactions.runWithSuppressedFocusOpen(() => {
              resolved.focus();
            });
          }
        }
      },
      restoreFocusTo: this.restoreFocusTarget(),
    });
  }

  private restoreFocusTarget(): NonNullable<NonmodalOverlayActivationOptions['restoreFocusTo']> | null {
    const virtual = this.virtualAnchor !== undefined;
    // Resolve live at close time so synchronous DOM/disabled changes before hide() are honoured,
    // reusing the trigger observer's invalidated-on-mutation cache to avoid redundant style walks.
    const fallback = (): HTMLElement | null => {
      if (virtual || !this.triggerElement) return null;
      return this.triggerObserver.resolveCached(this.triggerElement, resolveOverlayAccessibleTrigger);
    };
    return overlayRestoreFocusTarget(this.callReturnFocusTo ?? this.returnFocusTo, this, fallback);
  }

  private updatePopoverRestoreFocusTarget(): void {
    const target = this.restoreFocusTarget();
    if (this.overlayHandle?.isActive()) {
      this.overlayHandle.updateRestoreFocusTo(target);
      return;
    }
    this.activatePopoverOverlay();
  }

  /**
   * Opens the popover anchored to an arbitrary rectangle instead of any DOM anchor.
   * Non-finite coordinates or dimensions are ignored and leave the current open/anchor state unchanged.
   */
  showAt(
    rect: OverlayVirtualRect,
    options?: { returnFocusTo?: FocusReturnTarget | undefined; interactionBoundary?: Element | undefined },
  ): void {
    const normalizedRect = normalizeVirtualRect(rect);
    if (!normalizedRect) return;
    this.finishVirtualClose();
    const restore = this.keepOpenTarget();
    this.virtualAnchor = virtualAnchorFromRect(normalizedRect);
    this.callReturnFocusTo = options?.returnFocusTo ?? undefined;
    this.virtualInteractionBoundary = options?.interactionBoundary;
    this.peers.syncMembership();
    this.syncInteractionTrigger();
    if (this.open) {
      this.disclosure.keep(true);
      this.updatePopoverRestoreFocusTarget();
      this.positionPopup();
      return;
    }
    void this.show();
    restore();
  }

  /** Remembers where the popover opens and returns focus. The result puts that back unless it opened;
   *  inside a running request it does nothing, because the request that is running decides. */
  private keepOpenTarget(): () => void {
    if (this.disclosure.requesting) return () => {};
    const { virtualAnchor, callReturnFocusTo, virtualInteractionBoundary } = this;
    return () => {
      if (this.open) return;
      this.callReturnFocusTo = callReturnFocusTo;
      if (this.virtualAnchor === virtualAnchor && this.virtualInteractionBoundary === virtualInteractionBoundary) return;
      this.virtualAnchor = virtualAnchor;
      this.virtualInteractionBoundary = virtualInteractionBoundary;
      this.peers.syncMembership();
      this.syncInteractionTrigger();
    };
  }

  private resolveAnchor(
    trigger: Element | null | undefined = this.triggerElement,
  ): Element | VirtualAnchor | null {
    const direct = this.anchor;
    const liveDirect = direct !== null && (safeNodeType(direct) !== 1 || isConnectedOf(direct));
    const anchor = liveDirect ? direct : this.connectedForElement ?? direct;
    return resolveOverlayAnchor(this, {
      virtualAnchor: this.virtualAnchor,
      anchor: liveVirtualElement(this.virtualElement) ? this.virtualElement : anchor,
      for: this.connectedForElement ? '' : this.for,
      trigger,
    });
  }

  private inUpdated = false;
  private popupHiddenSyncToken = 0;

  private syncPopupHidden(hidden: boolean, popup: HTMLElement | null): void {
    // The element may disagree with the state: server markup is hidden when no anchor resolved there.
    if (popup) popup.hidden = hidden;
    if (this.popupHidden === hidden) return;
    if (!this.inUpdated) {
      this.popupHidden = hidden;
      return;
    }
    const token = ++this.popupHiddenSyncToken;
    queueMicrotask(() => {
      if (token === this.popupHiddenSyncToken && this.isConnected) this.popupHidden = hidden;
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
      this.sameTurnPlacement = false;
      this.positionedAnchor = undefined;
      this._resolvedPlacement = null;
      this.anchorPositioned = false;
      if (this.open && !anchor) this.syncPopupHidden(true, popup);
      return;
    }
    this.syncPopupHidden(false, popup);
    if (anchor !== this.positionedAnchor) {
      this.anchorPositioned = false;
    }
    const generation = this.positioningGeneration;
    const pendingContent = !this.anchorPositioned ? waitForPendingContentUpdates(this) : null;
    if ((this.openedByInteraction || pendingContent) && !this.anchorPositioned) {
      if (this.sameTurnPlacement) {
        this.sameTurnPlacement = false;
        popup.removeAttribute('data-placing');
        popup.toggleAttribute('inert', true);
      }
      this.cleanup = Object.assign(
        () => {
          this.transientRevealFrame.cancel();
          pendingContent?.cancel();
        },
        {
          ready: (async () => {
            if (this.openedByInteraction) {
              const current = await this.transientRevealFrame.wait();
              if (
                !current ||
                generation !== this.positioningGeneration ||
                !this.open ||
                this.resolveAnchor() !== anchor
              ) {
                pendingContent?.cancel();
                return false;
              }
            }
            if (pendingContent) {
              await pendingContent.ready;
              if (
                generation !== this.positioningGeneration ||
                !this.open ||
                this.resolveAnchor() !== anchor
              ) {
                return false;
              }
            }
            return this.startPositioning(generation, anchor, popup, arrowElement, bridgeElement);
          })(),
        },
      );
      return;
    }
    void this.startPositioning(generation, anchor, popup, arrowElement, bridgeElement);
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
  ): Promise<boolean> {
    this.placedTopLayer = syncTopLayerRelease(popup, this.placedTopLayer, this.topLayer);
    const direction = this.isDirectionSensitive
      ? (this.positioningDirection ?? this.effectiveDirection)
      : 'ltr';
    const strategy = this.pendingPositioningStrategy ?? this.resolvedPositioningStrategy;
    this.pendingPositioningStrategy = undefined;
    const operation = deferredPlaceReady(anchor, popup, {
      placement: rtlAwarePlacement(this.placement, this, direction),
      ...topLayerPlacement(this.topLayer, strategy),
      concealWhenLoaded: !this.sameTurnPlacement,
      offset: finiteNumber(this.distance, this.defaultDistance),
      extraOffset:
        this.defaultDistance === 0 && this.rendersArrow && arrowElement
          ? () => computeArrowTipAllowance(this, this.defaultDistance, this.rendersArrow, arrowElement, popup)
          : undefined,
      skidding: finiteNumber(this.skidding, 0),
      sync: this.positioningSync,
      arrow: this.rendersArrow && arrowElement ? arrowElement : undefined,
      arrowPadding: Math.max(0, finiteNumber(this.arrowPadding, 0)),
      hoverBridge: this.rendersHoverBridge && bridgeElement ? bridgeElement : undefined,
      onPlaced: ({ placement, arrow }) => {
        const becamePositioned = !this.anchorPositioned || this.positionedAnchor !== anchor;
        this.positionedAnchor = anchor;
        this._resolvedPlacement = placement;
        this.anchorPositioned = true;
        const side = applyOverlayArrow(arrowElement, {
          placement,
          coords: arrow,
          enabled: this.rendersArrow,
          arrowPlacement: this.arrowPlacement,
          arrowPadding: Math.max(0, finiteNumber(this.arrowPadding, 0)),
          rtl:
            this.isDirectionSensitive &&
            (this.positioningDirection ?? this.effectiveDirection) === 'rtl',
          sizeProperty: '--arrow-size',
          fallbackSizeProperty: '--lr-overlay-arrow-size',
        });
        const previousSide = this.resolvedSide;
        this.resolvedSide = side;
        if (this.rendersArrow && side !== previousSide) this.requestUpdate('resolvedSide', previousSide);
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
    void operation.ready.then((positioned) => {
      if (!positioned && generation === this.positioningGeneration && this.open) {
        void this.forceClose({ focusTrigger: false });
      }
    });
    return operation.ready;
  }

  private syncTriggerA11y(): void {
    const renderRoot = this.renderRoot as ShadowRoot | undefined;
    const popup = renderRoot?.querySelector<HTMLElement>('[part~="popup"]') ?? null;
    const contribution = {
      attributes: {
        'aria-haspopup': this.triggerPopupRole === 'none' ? null : this.triggerPopupRole,
        'aria-expanded': this.open ? 'true' : 'false',
      },
      controls: popup ? [popup] : [],
    };
    const accessibleTrigger = this.triggerObserver.resolveCached(
      this.triggerElement,
      resolveOverlayAccessibleTrigger,
    );
    this.triggerObserver.observe(this.triggerElement ?? null, accessibleTrigger);
    const semanticTrigger =
      accessibleTrigger && !this.isHoverCard && supportsTriggerExpansion(accessibleTrigger)
        ? accessibleTrigger
        : null;
    if (this.accessibleTriggerAria) {
      this.accessibleTriggerAria.update(semanticTrigger, contribution);
    } else {
      this.accessibleTriggerAria = acquireAriaOwnership(semanticTrigger, contribution);
    }
    if (this.open && this.overlayHandle?.isActive() && !this.virtualAnchor) {
      this.overlayHandle.updateRestoreFocusTo(this.restoreFocusTarget());
    }
  }

  private releaseTriggerA11y(): void {
    this.triggerObserver.release();
    this.accessibleTriggerAria?.release();
    this.accessibleTriggerAria = undefined;
  }

  private onTriggerSlotChange = (event: Event): void => {
    this.collectTriggerFromSlot(event.currentTarget as HTMLSlotElement);
  };

  private collectTriggerFromSlot(slot: HTMLSlotElement): void {
    const next = slot.assignedElements({ flatten: true })[0] as HTMLElement | undefined;
    if (next === this.slottedTrigger) return;
    this.slottedTrigger = next;
    this.syncInteractionTrigger(true);
  }

  private setOpen(next: boolean): void {
    if (this._open === next) return;
    const old = this._open;
    this.openingFocus = next ? captureOpeningFocus(this) : undefined;
    this._open = next;
    if (!next) {
      // Only for the opening that ends here. Its overlay keeps the focus target it was given.
      this.virtualAnchor = undefined;
      this.callReturnFocusTo = undefined;
      this.virtualInteractionBoundary = undefined;
      // Return focus before closing attributes/states dirty the popup subtree so trigger focus
      // availability checks do not force a style recalc across the closing popup.
      if (this.overlayHandle !== undefined) this.finishClose();
    }
    this.peers.syncMembership();
    if (!next || !this.hasUpdated || !this.isConnected) {
      setCustomState(this.popoverInternals, 'open', next);
    }
    this.requestUpdate('open', old);
  }

  private syncOpenAttribute(): void {
    this.toggleAttribute('open', this._open);
  }

  /** Open the popover. Emits `lr-show` first — vetoing it leaves the popover closed — and
   *  `lr-after-show` once the popup's transition has finished. */
  show(options?: { returnFocusTo?: FocusReturnTarget | null | undefined }): Promise<void> {
    const returnFocusTo = options?.returnFocusTo ?? undefined;
    if (!this.canOpen) return Promise.resolve();
    this.finishVirtualClose();
    if (this.open) {
      if (returnFocusTo) {
        this.callReturnFocusTo = returnFocusTo;
        this.updatePopoverRestoreFocusTarget();
      }
      return this.disclosure.show();
    }
    const restore = this.keepOpenTarget();
    if (returnFocusTo) this.callReturnFocusTo = returnFocusTo;
    const opening = this.disclosure.show(() => !this.peers.closePeers());
    restore();
    return opening;
  }

  /** Programmatically close the popover and return focus to its trigger by default. */
  hide(options?: { focusTrigger?: boolean | undefined }): Promise<void> {
    const focusTrigger = options?.focusTrigger;
    return this.disclosure.hide(() => this.prepareClose({ focusTrigger }));
  }

  private closeForInitialPeerReconciliation(): void {
    this.disclosure.reset();
    this.invalidatePositioning();
    this.interactions.stopLightDismiss();
    this.pendingRestoreFocus = undefined;
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = undefined;
    this.positionedAnchor = undefined;
    this._resolvedPlacement = null;
    this.anchorPositioned = false;
    this.popupHidden = true;
    this.setOpen(false);
    this.syncOpenAttribute();
  }

  private forceClose(options?: { focusTrigger?: boolean }): Promise<void> {
    return this.disclosure.forceClose(() => this.prepareClose(options));
  }

  private prepareClose(options?: { focusTrigger?: boolean | undefined }): void {
    if (options?.focusTrigger === false) {
      this.pendingRestoreFocus = false;
      this.overlayHandle?.deactivate({ restoreFocus: false });
      this.overlayHandle = undefined;
    } else if (options?.focusTrigger === true) {
      this.pendingRestoreFocus = true;
    } else {
      const hasExplicitTarget = this.callReturnFocusTo != null || this.returnFocusTo != null;
      this.pendingRestoreFocus = this.interactions.hasFocusWithinPopup() || hasExplicitTarget;
    }
    if (!this.anchorPositioned) this.popupHidden = true;
  }

  private emitRequest(name: 'lr-show' | 'lr-hide', cancelable: boolean): CustomEvent<null> {
    const host = this as LyraPopover<LyraPopoverEventMap>;
    return name === 'lr-show'
      ? host.emit('lr-show', null, { cancelable: true })
      : host.emit('lr-hide', null, { cancelable });
  }

  private emitSettledLifecycle(name: 'lr-after-show' | 'lr-after-hide'): CustomEvent<null> {
    return (this as LyraPopover<LyraPopoverEventMap>).emit(name);
  }

  private readonly disclosure = new AnchoredDisclosureController({
    host: this,
    isOpen: () => this._open,
    mustClose: () => !this.canOpen,
    setOpen: (value) => this.setOpen(value),
    emit: (name, cancelable) =>
      name === 'lr-show' || name === 'lr-hide'
        ? this.emitRequest(name, cancelable).defaultPrevented
        : this.emitSettledLifecycle(name).defaultPrevented,
    popup: () => this.renderRoot.querySelector<HTMLElement>('[part~="popup"]'),
    readyToShow: async (isCurrent) => {
      const positioned = await waitForDeferredPlacement(() => this.cleanup);
      return isCurrent() && this.open && positioned && this.anchorPositioned;
    },
    animate: (showing, popup) => {
      const offset = 'translateY(var(--lr-size-neg-0-25rem))';
      return animateRegistered(
        this,
        popup,
        `${this.animationNamespace}.${showing ? 'show' : 'hide'}`,
        () => this.effectiveDirection,
        {
          keyframes: showing
            ? [{ opacity: 0, transform: offset }, { opacity: 1, transform: 'translateY(0)' }]
            : [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: offset }],
          durationProperties: this.animationDurationProperties(showing),
          easingProperties: ['--lr-easing-standard'],
          holdWhilePressed: showing,
        },
      );
    },
    afterHide: () => {
      this.popupHidden = true;
    },
  });

  override render(): TemplateResult {
    const popupRole = this.popupSurfaceRole;
    // Bind flush to avoid blank lines under inherited preserving white-space.
    return html`<span part="trigger" @click=${this.interactions.onTriggerClick} @keydown=${this.onTriggerKeyDown}
        ><slot name="trigger" @slotchange=${this.onTriggerSlotChange}></slot
      ></span>${this.rendersHoverBridge
        ? html`<span part="hover-bridge" aria-hidden="true"></span>`
        : nothing}<div id=${this.popupId} part=${this.popupPartNames} role=${popupRole ?? nothing}
        aria-label=${popupRole ? this.effectivePopupLabel : nothing}
        ?hidden=${this.popupHidden}
        ?inert=${live(this.popupHidden || !this.open || (!this.anchorPositioned && !this.sameTurnPlacement))}
        ?data-hidden=${live(!this.open || !this.anchorPositioned)}
        ?data-placing=${live(this.open && !this.anchorPositioned && this.sameTurnPlacement)}
        ?data-has-arrow=${this.rendersArrow}
        @mouseenter=${this.interactions.onPopupPointerEnter} @mouseleave=${this.interactions.onPopupPointerLeave}
        ?data-closable=${this.closable} @click=${this.interactions.onPopupClick}
        ><span class="glass-scroll-layer" aria-hidden="true"></span
        >${this.closable ? html`<button type="button" part="close-button"
          role=${popupRole === 'menu' ? 'menuitem' : nothing}
          aria-label=${this.localize('close')} @click=${() => { void this.hide({ focusTrigger: true }); }}>${closeIcon()}</button>` : nothing}<div
          part=${this.contentPartNames}>${this.renderPopupContent()}</div
        >${this.rendersArrow
          ? html`<span part=${this.arrowPartNames + ' arrow-' + this.resolvedSide}></span>`
          : nothing}</div>`;
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-popover': LyraPopover; } }
