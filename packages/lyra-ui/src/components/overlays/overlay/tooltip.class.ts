import { setCustomState } from '../../../internal/custom-states.js';
import { attributeOf, hasAttributeOf, safeNodeType } from '../../../internal/safe-dom-read.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { AnchoredDisclosureController } from './anchored-disclosure-controller.js';
import {
  html,
  nothing,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { live } from 'lit/directives/live.js';
import { property, state } from 'lit/decorators.js';
import type { Placement } from '@floating-ui/dom';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { LYRA_CONTEXT_UPDATE } from '../../../internal/context-update.js';
import {
  acquireAriaOwnership,
  type AriaOwnershipLease,
} from '../../../internal/aria-ownership.js';
import type { FocusReturnTarget } from '../../../internal/deferred-focus-return.js';
import {
  deferredPlaceReady as place,
  isAnchoredOverlayRuntimeReady,
  syncTopLayerRelease,
  topLayerPlacement,
  waitForDeferredPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import {
  virtualAnchorFromRect,
  type VirtualAnchor,
} from '../../../internal/positioner-geometry.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { parseCssTimeToken } from '../../../internal/css-motion-time.js';
import { finiteDuration, finiteNumber } from '../../../internal/numbers.js';
import {
  declaredDefaultConverter,
  literalSetConverter,
  omittedEmptyStringConverter,
  blankNumberConverter,
} from '../../../internal/converters.js';
import type { PlaceStrategy } from '../../../internal/positioner.js';
import {
  PositioningStrategyState,
  positioningStrategyConverter,
  resolveEffectivePositioningStrategy,
} from '../../../internal/positioning-strategy.js';
import {
  activateNonmodalOverlay,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { animateRegistered } from '../../../internal/registered-animation.js';
import { applyOverlayArrow, type LyraArrowPlacement } from '../../../internal/overlay-arrow.js';
import {
  isHovered,
  normalizeVirtualRect,
  overlayRestoreFocusTarget,
  OverlayAnchorIdentity,
  OverlayDelayTimer,
  resolveOverlayAnchor,
  resolveOverlayAccessibleTrigger,
  resolveOverlayInteractionTrigger,
  type OverlayVirtualRect,
} from '../../../internal/overlay-shared.js';
import { OverlayTriggerObserver } from '../../../internal/overlay-trigger-a11y.js';
import { syncTooltipOverflowState } from './overlay-positioning.js';
import { TooltipContentController, type TooltipContentSnapshot } from './tooltip-content-controller.js';
import { tooltipStyles } from './overlay.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_popover } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Default delay (ms) before an interaction opens the tooltip. */
const DEFAULT_SHOW_DELAY = 150;
/** Default delay (ms) before an interaction closes it again — none, so leaving is immediate. */
const DEFAULT_HIDE_DELAY = 0;
/** Default anchor-offset distance (px), passed to Floating UI's `offset()` middleware. */
const DEFAULT_DISTANCE = 8;

/** A partial DOM can report a structural lookalike from `activeElement`. The composed-parent walk
 * behind `composedContains()` requires a native Element, so contain failed brand checks here. */
function safelyComposedContains(container: Element, candidate: unknown): boolean {
  try {
    return (
      safeNodeType(candidate) === 1 &&
      composedContains(container, candidate as Element)
    );
  } catch {
    return false;
  }
}

/** One keyword of the space-separated `trigger` list. `focus` means keyboard focus: the focused
 *  control must match `:focus-visible` and the last input must not have been a pointer press. */
export type LyraTooltipTrigger = 'hover' | 'focus' | 'click' | 'manual';

/** How tooltip text participates in the trigger's accessible name or description. */
export type LyraTooltipLabelMode = 'description' | 'label' | 'none';

const TOOLTIP_LABEL_MODE = literalSetConverter<LyraTooltipLabelMode>(
  ['description', 'label', 'none'],
  'description',
);

export type { LyraArrowPlacement, OverlayVirtualRect, PlaceStrategy };

export interface LyraTooltipEventMap {
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
}

/**
 * `<lr-tooltip>` — a localized tooltip for a consumer-owned trigger. It accepts both mapped
 * light-DOM shapes without ambiguity: a Web Awesome-style named `trigger` plus default content,
 * or a Shoelace-style default trigger plus `content`/`slot="content"` content.
 * Plain content uses tooltip semantics. When the active content slot contains an actionable descendant
 * (including native controls, authored sequential focus stops, explicit ARIA widgets, and controls
 * inside a nested custom element's open shadow root), the popup promotes to a named
 * dialog and remains open while pointer or focus is inside so its controls can be reached. Escape
 * from popup content closes it and restores focus to the trigger. Prefer `<lr-popover>` when
 * click-to-open ownership is desired.
 * Forwarding slots are followed through their live composed assignments: reassignment, descendant
 * text/actionability changes, and restoration of a forwarding slot's fallback all update the
 * description and popup role. Image alternatives and bounded, cycle-safe `aria-labelledby`
 * traversal participate too; referenced roots are observed for text and identity changes even
 * when a target is external or not yet present. A host `aria-label` wins by attribute presence, so
 * an explicit empty label suppresses both derived content text and the localized actionable-popup
 * fallback.
 *
 * Content is read once when it is assigned, and then kept current only while something consumes
 * it: while the tooltip is open, while its trigger has focus, and always in `label-mode="label"`
 * (the content is then the trigger's accessible name). A closed description-mode tooltip does no
 * content observation; an edit made while closed is picked up when the trigger takes focus or the
 * tooltip opens, which is when the description is exposed.
 *
 * Interaction/ARIA ownership is independent of positioning. A slotted trigger wins; without one,
 * a live HTML element resolved by `for` receives the configured interaction listeners and
 * the selected label-mode relationship. A direct `.anchor` is positioning-only. `showAt()`'s virtual anchor wins
 * positioning and deliberately has no DOM interaction/ARIA owner while active. Losing the sole
 * live positioning anchor force-closes the tooltip, while a remaining slotted/`for` fallback is
 * rebound and keeps the tooltip open.
 *
 * `trigger` is a space-separated list of `hover`, `focus`, `click` and `manual`, defaulting to
 * `"hover focus"`. `focus` means keyboard focus: the focused element must match `:focus-visible`
 * and the last input must not have been a pointer press. Pointer, touch and scripted focus that
 * follows them do not open it, but any focus inside the trigger still wires its description; use
 * `show()` for scripted reveals. This narrows `wa-tooltip`/`sl-tooltip` focus activation
 * deliberately, following the WAI-ARIA tooltip pattern. The check reads the control that actually
 * holds focus, including one inside a shadow-root trigger.
 * `manual` (in the list, or the standalone `manual` boolean) means only
 * `show()`/`hide()`/`open` move it. `show-delay` and `hide-delay` are independent, so a tooltip
 * can linger after the pointer leaves without also being slow to appear. A pointer that reaches
 * the bubble within the hide delay keeps a `hover` tooltip open while it rests there (plain text
 * included); leaving both trigger and bubble, or Escape, closes it. With both `hover` and `click`,
 * one touch tap is one opening: the click that ends the tap never toggles closed what that tap's
 * compatibility hover just opened. The bubble resets `white-space`, so content wraps inside it
 * even when the trigger sits in a `nowrap` context.
 * Motion resolves through `tooltip.show`/`tooltip.hide` in the public animation registry.
 * Content/trigger observers and delayed transitions bind to the current owner window; disconnect
 * and cross-document adoption cancel the old realm before reconnect creates replacements.
 *
 * In the default description mode, while open, and whenever focus is inside the trigger (when `focus` is among the active
 * keywords), the trigger's `aria-describedby` targets a hidden text proxy in this component's
 * light DOM rather than the shadow-private popup. Native triggers can resolve that ID directly.
 * A description is only announced on the node that actually holds focus, so a custom-element
 * trigger also has the proxy applied to its first focusable descendant (through slots and nested
 * open shadow roots) — reaching `<lr-select>`, `<lr-switch>`, `<lr-chip>` and consumer-authored
 * wrappers, not only the components that forward their own host `aria-describedby`. Descendants
 * inside a shadow root are linked through `ariaDescribedByElements`, where the serialized internal
 * attribute is intentionally empty; descriptions the control already had are kept, merged while
 * described and restored once the tooltip is neither open nor focused, when the trigger is
 * replaced, or when the tooltip disconnects.
 * In label mode the same proxy names both targets through `aria-labelledby` even while closed.
 * In none mode the tooltip contributes neither relationship.
 * Bubbling `focusin`/`focusout` observes those real composed targets, and moving focus within the
 * trigger or between interactive popup controls does not spuriously close the tooltip.
 *
 * Open popovers, dropdowns and tooltips reposition when their effective host or inherited text direction changes, preserving open state and lifecycle events. Removing content safely omits tooltip fallback text.
 *
 * @customElement lr-tooltip
 * @slot trigger - The highest-priority interaction/ARIA owner; a Lyra-original addition, mirroring
 *   `<lr-popover>`'s own `@slot trigger`.
 * @slot - Web Awesome shape: tooltip content, its only slot; Shoelace shape: the trigger when no
 *   named trigger is present.
 * @slot content - Shoelace shape: tooltip content when the default slot owns the trigger.
 * @event lr-show - The tooltip is about to open. Cancelable — `preventDefault()` keeps it closed.
 * @event lr-after-show - The tooltip is open and its transition has finished.
 * @event lr-hide - The tooltip is about to close. Conditionally cancelable: `preventDefault()` keeps
 *   it open, unless the tooltip is disabled.
 * @event lr-after-hide - The tooltip is closed and its transition has finished.
 * @method show - `show(options?: { returnFocusTo?: FocusReturnTarget | null }): Promise<void>` — open
 *   immediately and settle after `lr-after-show`. `options.returnFocusTo` sets where a
 *   focus-returning close sends focus for this opening only; it wins over the `returnFocusTo`
 *   property and is cleared on close.
 * @method hide - `hide(): Promise<void>` — close immediately and settle after `lr-after-hide`.
 * @csspart trigger - The trigger wrapper.
 * @csspart base - Compatibility name for the tooltip popup wrapper; it is the same node as
 *   `tooltip`.
 * @csspart tooltip - The tooltip popup wrapper. It is the same node as `base`.
 * @csspart popup - The tooltip popup. It is the same node as `base` and `tooltip`.
 * @csspart base__popup - Shoelace exported popup alias on the same node.
 * @csspart tooltip__popup - Web Awesome-named alias on the same popup node.
 * @csspart body - Tooltip content wrapper.
 * @csspart arrow - The arrow element, rendered unless `without-arrow` is set. Its part name also
 *   carries the resolved side (`arrow-top`, `arrow-bottom`, `arrow-left`, `arrow-right`).
 * @csspart base__arrow - Shoelace exported alias on the arrow.
 * @csspart tooltip__arrow - Web Awesome-named alias on the arrow.
 * @cssprop [--max-width=var(--lr-tooltip-max-inline-size,var(--lr-size-20rem))] - Maximum inline
 * size of the tooltip.
 * @cssprop --lr-tooltip-max-inline-size - Retained Lyra fallback for `--max-width`.
 * @cssprop --lr-tooltip-bg - Tooltip background color (default `--lr-color-neutral`).
 * @cssprop --lr-tooltip-color - Tooltip text color (default `--lr-color-on-neutral`).
 * @cssprop [--lr-tooltip-line-height=var(--lr-line-height-compact)] - Line height of tooltip text.
 * @cssprop [--arrow-size=var(--lr-tooltip-arrow-size,var(--lr-size-0-375rem))] - Half-width of the
 * arrow square.
 * @cssprop --lr-tooltip-arrow-size - Retained Lyra fallback for `--arrow-size`.
 * @cssprop [--show-delay=150ms] - Interaction show delay when `show-delay` is not explicit.
 * @cssprop [--hide-delay=0ms] - Interaction hide delay when `hide-delay` is not explicit.
 * @cssprop --lr-overlay-surface - Shared floating-surface fill. Advertised here because this tag's
 *   rules live in the stylesheet module `lr-popover` also composes; a tooltip bubble paints from
 *   `--lr-tooltip-bg` and is outside the overlay-surface family.
 * @cssprop --lr-overlay-border - Shared floating-surface edge colour. Excluded alongside
 *   `--lr-overlay-surface`: the bubble draws no border outside forced colours.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-xs)] - Tooltip corner radius.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Tooltip shadow.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for
 *   {@link positioningStrategy}/`hoist`, read from computed style when the bubble is
 *   (re)positioned.
 * @status stable
 * @since 4.0.0
 */
export class LyraTooltip extends LyraElement<LyraTooltipEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    popover: LYRA_DEFAULT_popover,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, tooltipStyles];
  private _open = false;
  /** Whether the tooltip is open. Assigning it runs the full `lr-show`/`lr-hide` lifecycle.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next);
    if (!normalized) this.cancelPendingTransition();
    if (this.disclosure.handleOpenWrite(normalized, this.hasUpdated)) return;
    if (normalized) void this.show();
    else void this.hide();
  }
  /** Space-separated interaction list (`hover`, `focus`, `click`, `manual`). */
  @property({ converter: declaredDefaultConverter('hover focus') }) trigger = 'hover focus';
  private _labelMode: LyraTooltipLabelMode = 'description';
  /** Relationship between the trigger and tooltip text (`description`, `label`, or `none`).
   * @default 'description' */
  @property({ attribute: 'label-mode', converter: TOOLTIP_LABEL_MODE })
  get labelMode(): LyraTooltipLabelMode {
    return this._labelMode;
  }
  set labelMode(next: LyraTooltipLabelMode) {
    this._labelMode = TOOLTIP_LABEL_MODE.normalize(next);
  }
  /** Equivalent to including `manual` in `trigger`. */
  @property({ type: Boolean }) manual = false;
  /** Delay (ms) before an interaction opens the tooltip. */
  @property({ converter: blankNumberConverter(150), attribute: 'show-delay' }) showDelay = 150;
  /** Delay (ms) before an interaction closes the tooltip again. */
  @property({ converter: blankNumberConverter(0), attribute: 'hide-delay' }) hideDelay = 0;
  /** Preferred side and alignment of the tooltip relative to its anchor. Defaults to `top`. */
  @property({ reflect: true, converter: declaredDefaultConverter('top') })
  placement: Placement = 'top';
  /** Anchor-offset distance (px) passed to Floating UI's `offset()` middleware. */
  @property({ converter: blankNumberConverter(8) }) distance = 8;
  /** Offset along the anchor's edge, in pixels — Floating UI's cross-axis offset. */
  @property({ converter: blankNumberConverter(0) }) skidding = 0;
  private _for = '';
  /** Id of an element elsewhere in this tooltip's own root used as anchor and fallback trigger. */
  @property({ reflect: true, converter: omittedEmptyStringConverter })
  get for(): string {
    return this._for;
  }
  set for(next: string | null) {
    this._for = next ?? '';
  }
  /** Positioning-only element anchor. */
  @property({ attribute: false }) anchor: Element | null = null;
  /** Prevents interaction/programmatic opening and closes an open tooltip. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  private readonly strategy = new PositioningStrategyState(this);
  /** CSS positioning scheme the popup is laid out with (`absolute` or `fixed`).
   * @default 'absolute' */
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
  /** Retained boolean alias of {@link positioningStrategy} (`hoist` === `positioningStrategy === 'fixed'`).
   * @default false */
  @property({ type: Boolean, reflect: true })
  get hoist(): boolean {
    return this.strategy.hoist;
  }
  set hoist(next: boolean) {
    this.strategy.setHoist(next);
  }
  /** Shows the open bubble in the browser top layer wherever the native Popover API exists.
   * @default false */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  private placedTopLayer?: boolean;
  /** Suppresses the arrow that otherwise points at the anchor. */
  @property({ type: Boolean, attribute: 'without-arrow', reflect: true }) withoutArrow = false;
  /** Where the arrow sits along the popup's edge. `anchor` tracks the anchor's centre. */
  @property({ attribute: 'arrow-placement', converter: declaredDefaultConverter('anchor') })
  arrowPlacement: LyraArrowPlacement = 'anchor';
  /** Keeps the arrow this far from the popup's corners, in pixels. */
  @property({ converter: blankNumberConverter(0), attribute: 'arrow-padding' }) arrowPadding = 0;
  /** Lays the trigger out at full width: the host, `trigger` part, and slotted trigger stretch to `inline-size: 100%`. */
  @property({ type: Boolean, attribute: 'full-width-trigger', reflect: true }) fullWidthTrigger = false;
  /** Lays the trigger out at full height: the host, `trigger` part, and slotted trigger stretch to `block-size: 100%`, for stretch-aligned grid tiles or full-height cells. */
  @property({ type: Boolean, attribute: 'full-height-trigger', reflect: true }) fullHeightTrigger = false;
  /** Plain-text tooltip content, painted when the active content slot carries nothing of its own. */
  @property({ converter: declaredDefaultConverter('') }) content = '';
  /** Accessible name for the tooltip and its trigger description; a host `aria-label` wins. */
  @property({ attribute: 'aria-label', converter: declaredDefaultConverter('') }) accessibleLabel = '';
  /** Persistent focus-return target for focus-returning closes.
   * @default null */
  @property({ attribute: false }) returnFocusTo: FocusReturnTarget | null = null;
  private readonly tooltipInternals = attachInternalsSafely(this);
  private triggerElement?: HTMLElement;
  private slottedTriggerElement?: HTMLElement;
  private namedTriggerMode = true;
  @state() private interactiveContent = false;
  @state() private blankContentAssignment = false;
  /** Only the arrow shows the side, so only an arrow renders when it changes. */
  private resolvedSide: 'top' | 'bottom' | 'left' | 'right' = 'top';
  private _anchorPositioned = false;
  /** True when the current open will place within the same turn's microtask queue (runtime
   *  loaded, not top-layer), so `[data-hidden]` stays opacity-only without toggling inherited
   *  `visibility` or `pointer-events`. */
  private sameTurnPlacement = false;
  /** Applied to the popup directly: placing it needs no render of the host. */
  private get anchorPositioned(): boolean { return this._anchorPositioned; }
  private set anchorPositioned(next: boolean) {
    if (this._anchorPositioned === next) return;
    this._anchorPositioned = next;
    if (next) this.sameTurnPlacement = false;
    const popup = this.renderRoot?.querySelector('[part~="popup"]');
    popup?.toggleAttribute('data-hidden', !this.open || !next);
    popup?.toggleAttribute('data-placing', this.open && !next && this.sameTurnPlacement);
  }
  @state() private popupHidden = true;
  private positionedAnchor?: Element | VirtualAnchor;
  private positioningDirection?: 'ltr' | 'rtl';
  private pendingPositioningStrategy?: PlaceStrategy;
  private directionChanged = false;
  private readonly anchorIdentity = new OverlayAnchorIdentity();
  private triggerAria?: AriaOwnershipLease;
  private accessibleTriggerAria?: AriaOwnershipLease;
  private readonly triggerObserver = new OverlayTriggerObserver(this, 'tooltip', () => {
    this.syncTriggerA11y();
  });
  private virtualAnchor?: VirtualAnchor;
  private callReturnFocusTo?: FocusReturnTarget;
  private cleanup?: DeferredOperationHandle;
  private placementPending = false;
  private readonly delayTimer = new OverlayDelayTimer();
  private restoreFocusOnClose = false;
  private suppressTriggerFocusOpen = false;
  private openedByPointer = false;
  private touchActivation?: { wasOpen: boolean };
  private overlayHandle?: OverlayHandle;
  private readonly tooltipId = nextId('tooltip');
  private readonly descriptionId = nextId('tooltip-description');
  private focusDescribesTrigger = false;
  private triggerSyncGeneration = 0;
  private positionAfterUpdate = false;

  private readonly contentController = new TooltipContentController(this, {
    open: () => this.open,
    labelMode: () => this.labelMode,
    content: () => this.content,
    focusDescribesTrigger: () => this.focusDescribesTrigger,
    placementPending: () => this.placementPending,
    activeContentSlot: () => this.activeContentSlot,
    descriptionId: this.descriptionId,
    renderRoot: () => this.renderRoot,
    syncNamedTriggerMode: (schedule) => this.syncNamedTriggerMode(schedule),
    inspectContent: () => this.inspectContent(),
    requestUpdateInteractiveContent: (fromShadowContentScan) => this.updateInteractiveContent(fromShadowContentScan),
    onSnapshot: (actionable, blank) => {
      this.interactiveContent = actionable;
      this.blankContentAssignment = blank;
    },
  });

  /** @internal */
  protected get shadowContentScanFrame(): number | undefined {
    return this.contentController.activeShadowContentScanFrame;
  }

  /** @internal */
  protected inspectContent(): TooltipContentSnapshot {
    return this.contentController.inspectContent();
  }

  /** @internal */
  protected updateInteractiveContent(fromShadowContentScan = false): void {
    this.contentController.updateInteractiveContent(fromShadowContentScan);
  }

  private get rendersArrow(): boolean {
    return !this.withoutArrow;
  }

  private get activeContentSlot(): HTMLSlotElement | null {
    const selector = this.namedTriggerMode
      ? '[part~="body"] slot:not([name])'
      : '[part~="body"] slot[name="content"]';
    const root = this.renderRoot ?? this.shadowRoot;
    return root?.querySelector<HTMLSlotElement>(selector) ?? null;
  }

  private syncNamedTriggerMode(schedule = true): void {
    const children = Array.from(this.children);
    const hasNamedTrigger = children.some((child) => attributeOf(child, 'slot') === 'trigger');
    const hasShoelaceContent =
      (this.content ?? '').length > 0 ||
      this.hasAttribute('content') ||
      children.some((child) => attributeOf(child, 'slot') === 'content');
    const next = hasNamedTrigger || (!hasShoelaceContent && (this.namedTriggerMode || Boolean(this.for || this.anchor)));
    if (next === this.namedTriggerMode) return;
    const old = this.namedTriggerMode;
    this.namedTriggerMode = next;
    if (schedule && this.hasUpdated) this.requestUpdate('namedTriggerMode', old);
  }

  private get triggerKeywords(): Set<string> {
    return new Set(String(this.trigger ?? '').trim().split(/\s+/).filter(Boolean));
  }
  private get isManual(): boolean {
    const keywords = this.triggerKeywords;
    return this.manual || keywords.size === 0 || keywords.has('manual');
  }
  private opensOn(keyword: LyraTooltipTrigger): boolean {
    return !this.isManual && this.triggerKeywords.has(keyword);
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
    if (this.open && this.isDirectionSensitive) {
      const direction = this.effectiveDirection;
      this.directionChanged = direction !== this.positioningDirection;
      this.positioningDirection = direction;
    } else {
      this.directionChanged = false;
    }
    this.syncNamedTriggerMode(false);
    if ((changed.has('manual') || changed.has('trigger')) && this.triggerElement) {
      this.syncClickListeners(this.triggerElement);
    }
    if (
      (changed.has('manual') || changed.has('trigger')) &&
      (this.isManual || (this.delayTimer.pendingDirection === 'show' && !this.triggerHoldsOpen()))
    ) {
      this.cancelPendingTransition();
    }
    if ((changed.has('manual') || changed.has('trigger')) && this.focusDescribesTrigger && !this.opensOn('focus')) {
      this.endFocusDescription();
      this.syncTriggerA11y();
    }
    if (changed.has('disabled') && this.disabled) {
      this.cancelPendingTransition();
      if (this.focusDescribesTrigger) {
        this.endFocusDescription();
        this.syncTriggerA11y();
      }
      if (this._open) {
        if (this.hasUpdated) void this.hide();
        else this.applyOpenState(false);
      }
    }
    if (this.anchorIdentity.lostAnchorProperty(changed, this.anchor) && this.open && !this.resolveAnchor()) {
      void this.forceClose();
    }
    if (changed.has('showDelay') && this.delayTimer.pendingDirection === 'show') this.requestTransition(true);
    if (changed.has('hideDelay') && this.delayTimer.pendingDirection === 'hide') this.requestTransition(false);
    if (changed.has('for')) {
      this.positionAfterUpdate = true;
      try {
        this.syncInteractionTrigger();
      } finally {
        this.positionAfterUpdate = false;
      }
    }
    if (changed.has('open') && !this.open) {
      this.sameTurnPlacement = false;
      this.anchorPositioned = false;
      this.pendingPositioningStrategy = undefined;
    }
    if (changed.has('open') && this.open) {
      this.popupHidden = false;
      this.sameTurnPlacement =
        this.hasUpdated &&
        this.isConnected &&
        !this.topLayer &&
        isAnchoredOverlayRuntimeReady();
    }
    if (changed.has('topLayer') && this.topLayer) this.sameTurnPlacement = false;
    if (changed.has('open') && this.open && this.hasUpdated && this.isConnected) {
      // Prime trigger observation and overlay stack registration before `[open]` / `inspectContent`
      // while preserving Lit update-queue activation order across concurrent overlays.
      if (this.triggerElement) {
        const control = this.triggerObserver.resolveCached(
          this.triggerElement,
          resolveOverlayAccessibleTrigger,
        );
        this.triggerObserver.observe(this.triggerElement, control);
      }
      if (this.requiresOverlayManager && !this.overlayHandle?.isActive()) {
        this.activateTooltipOverlay(false);
      }
      // Reflect `[open]` before inspecting so `lr-tooltip[open]` rules apply on this pass and
      // `interactiveContent` updates `role="dialog"` within the same render.
      if (!this.hasAttribute('open')) this.setAttribute('open', '');
      if (this.sameTurnPlacement) {
        this.renderRoot?.querySelector('[part~="popup"]')?.setAttribute('data-placing', '');
      }
      this.updateInteractiveContent();
    }
    if (changed.has('labelMode') && this.hasUpdated && this.isConnected) {
      if (this.contentController.contentNeeded) this.updateInteractiveContent();
      else this.contentController.observeStructureOnly();
    }
    if (changed.has('anchor') || changed.has('for')) this.anchorPositioned = false;
    if (
      this.open &&
      this.isConnected &&
      (this.directionChanged ||
        changed.has('open') ||
        changed.has('placement') ||
        changed.has('distance') ||
        changed.has('skidding') ||
        changed.has('for') ||
        changed.has('anchor') ||
        changed.has('positioningStrategy') ||
        changed.has('topLayer') ||
        changed.has('withoutArrow') ||
        changed.has('arrowPlacement') ||
        changed.has('arrowPadding') ||
        changed.has('interactiveContent'))
    ) {
      this.pendingPositioningStrategy = resolveEffectivePositioningStrategy(
        this,
        this.strategy.authored,
        'absolute',
      );
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('for') || changed.has('anchor') || changed.has('open')) {
      this.syncAnchorIdentityObservation();
    }
    if (changed.has('returnFocusTo') && !changed.has('open') && this.overlayHandle?.isActive()) {
      this.overlayHandle.updateRestoreFocusTo(this.restoreFocusTarget());
    }
    if (
      this.directionChanged ||
      changed.has('open') ||
      changed.has('placement') ||
      changed.has('distance') ||
      changed.has('skidding') ||
      changed.has('for') ||
      changed.has('anchor') ||
      changed.has('positioningStrategy') ||
      changed.has('topLayer') ||
      changed.has('withoutArrow') ||
      changed.has('arrowPlacement') ||
      changed.has('arrowPadding') ||
      changed.has('interactiveContent')
    ) {
      this.cleanup?.();
      this.cleanup = undefined;
      if (this.open && this.isConnected) this.position();
      if (changed.has('open')) {
        if (this.open) {
          // A later opening read its content in `willUpdate()`.
          if (changed.get('open') === undefined) {
            void this.updateComplete.then(() => {
              if (this.open && this.isConnected) this.updateInteractiveContent();
            });
          }
          if (this.isConnected && this.requiresOverlayManager) {
            this.activateTooltipOverlay(this.anchorPositioned);
          }
        } else {
          this.positionedAnchor = undefined;
          this.finishClose();
          this.contentController.resyncObservation();
        }
      } else if (changed.has('interactiveContent') && this.open && this.isConnected) {
        this.activateTooltipOverlay();
      }
      this.syncTriggerA11y();
    }
    if (changed.has('labelMode')) this.syncTriggerA11y();
    // An empty host `aria-label` suppresses the text, but reads like an absent one as a property.
    if (changed.has('content') || changed.has('accessibleLabel') || changed.has(LYRA_CONTEXT_UPDATE)) {
      this.contentController.updateDescriptionProxy();
    }
  }

  /** Returns the focus of a closed tooltip and gives the interactions back to its trigger. */
  private finishClose(): void {
    const restoreFocus = this.restoreFocusOnClose;
    this.suppressTriggerFocusOpen = restoreFocus;
    try {
      this.overlayHandle?.deactivate({ restoreFocus });
    } finally {
      this.suppressTriggerFocusOpen = false;
    }
    this.overlayHandle = undefined;
    this.restoreFocusOnClose = false;
    this.syncInteractionTrigger();
  }

  /** Before an opening: a `showAt()` tooltip that closed but has not rendered since is still wired
   *  without its trigger. */
  private finishVirtualClose(): void {
    if (this.open || !this.isConnected || this.disclosure.requesting) return;
    if (this.resolveInteractionTrigger() !== this.triggerElement) this.finishClose();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const triggerSyncGeneration = ++this.triggerSyncGeneration;
    const triggerSyncDocument = this.ownerDocument;
    this.syncAnchorIdentityObservation();
    this.contentController.connect();
    this.syncInteractionTrigger();
    void this.updateComplete.then(() => {
      if (
        triggerSyncGeneration !== this.triggerSyncGeneration ||
        !this.isConnected ||
        this.ownerDocument !== triggerSyncDocument
      ) {
        return;
      }
      const slot = this.renderRoot.querySelector<HTMLSlotElement>('[part="trigger"] > slot');
      this.slottedTriggerElement = slot?.assignedElements({ flatten: true })[0] as HTMLElement | undefined;
      this.syncInteractionTrigger();
    });
    if (this.hasUpdated && this.open) {
      this.popupHidden = false;
      this.position();
      if (this.requiresOverlayManager) {
        if (this.overlayHandle?.isActive()) this.overlayHandle.resume();
        else this.activateTooltipOverlay();
      }
    }
  }

  override disconnectedCallback(): void {
    this.triggerSyncGeneration++;
    this.anchorIdentity.stop();
    this.cancelPendingTransition();
    this.cleanup?.();
    this.cleanup = undefined;
    this.overlayHandle?.suspend();
    if (this.triggerElement) this.unbindTrigger(this.triggerElement);
    this.releaseTriggerA11y();
    this.focusDescribesTrigger = false;
    this.triggerElement = undefined;
    this.contentController.disconnect();
    this.disclosure.reset();
    this.popupHidden = true;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.triggerSyncGeneration++;
    this.anchorIdentity.stop();
    this.cancelPendingTransition();
    this.contentController.adopt();
    this.releaseTriggerA11y();
  }

  private syncAnchorIdentityObservation(): void {
    this.anchorIdentity.stop();
    const directAnchor = this.open ? (this.anchor ?? undefined) : undefined;
    this.anchorIdentity.observe(this, directAnchor, this.for, () => this.anchor, (directAnchorRemoved) => {
      if (this.resolveInteractionTrigger() !== this.triggerElement || this.open || this.focusDescribesTrigger) {
        this.syncInteractionTrigger();
      }
      if (!this.open) return;
      const nextAnchor = this.resolveAnchor();
      if (directAnchorRemoved && !nextAnchor) {
        void this.forceClose();
        return;
      }
      if (nextAnchor !== this.positionedAnchor) this.position();
    });
  }

  private resolveInteractionTrigger(): HTMLElement | undefined {
    return resolveOverlayInteractionTrigger(this, this.virtualAnchor, this.slottedTriggerElement, this.for);
  }

  private syncInteractionTrigger(): void {
    const next = this.resolveInteractionTrigger();
    setCustomState(
      this.tooltipInternals,
      'external-trigger',
      Boolean(!this.slottedTriggerElement && (this.for || this.anchor || this.virtualAnchor)),
    );
    this.adoptTrigger(next);
  }

  private activateTooltipOverlay(focusAutofocus = true): void {
    if (!this.isConnected) return;
    const restoreFocusTarget = this.restoreFocusTarget();
    if (this.overlayHandle?.isActive()) {
      this.overlayHandle.updateRestoreFocusTo(restoreFocusTarget);
      return;
    }
    this.overlayHandle = activateNonmodalOverlay({
      host: this,
      panel: () => this.renderRoot.querySelector('[part~="popup"]') as HTMLElement | null,
      onEscape: () => void this.hide({ restoreFocus: this.shouldRestoreFocusAfterEscape() }),
      restoreFocusTo: restoreFocusTarget,
      passesPress: true,
    });
    if (focusAutofocus) this.overlayHandle.focusAutofocus();
  }

  private restoreFocusTarget(): HTMLElement | null | (() => HTMLElement | null) {
    const virtual = this.virtualAnchor !== undefined;
    const fallback = (): HTMLElement | null => (virtual ? null : this.accessibleTrigger);
    return overlayRestoreFocusTarget(this.callReturnFocusTo ?? this.returnFocusTo, this, fallback);
  }

  private shouldRestoreFocusAfterEscape(): boolean {
    if (this.virtualAnchor) return this.returnsVirtualFocus;
    const active = activeFocusFromHost(this);
    return safelyComposedContains(this, active);
  }

  /** Whether a `showAt()` tooltip was given a target that gets the focus on every close. */
  private get returnsVirtualFocus(): boolean {
    return this.virtualAnchor !== undefined && (this.callReturnFocusTo ?? this.returnFocusTo) != null;
  }

  private get requiresOverlayManager(): boolean {
    return this.open;
  }

  /** Opens the tooltip anchored to an arbitrary rectangle instead of any DOM anchor. */
  showAt(
    rect: OverlayVirtualRect,
    options?: { returnFocusTo?: FocusReturnTarget | null | undefined },
  ): void {
    const normalizedRect = normalizeVirtualRect(rect);
    if (!normalizedRect) return;
    this.finishVirtualClose();
    const restore = this.keepOpenTarget();
    this.virtualAnchor = virtualAnchorFromRect(normalizedRect);
    this.callReturnFocusTo = options?.returnFocusTo ?? undefined;
    this.syncInteractionTrigger();
    if (this.open) {
      this.disclosure.keep(true);
      this.activateTooltipOverlay();
      this.position();
      return;
    }
    void this.show();
    restore();
  }

  /** Remembers where the tooltip opens and returns focus. The result puts that back unless it opened;
   *  inside a running request it does nothing, because the request that is running decides. */
  private keepOpenTarget(): () => void {
    if (this.disclosure.requesting) return () => {};
    const { virtualAnchor, callReturnFocusTo } = this;
    return () => {
      if (this.open) return;
      this.callReturnFocusTo = callReturnFocusTo;
      if (this.virtualAnchor === virtualAnchor) return;
      this.virtualAnchor = virtualAnchor;
      this.syncInteractionTrigger();
    };
  }

  /** Open immediately, bypassing `show-delay` and whatever `trigger` allows. */
  show(options?: { returnFocusTo?: FocusReturnTarget | null | undefined }): Promise<void> {
    const returnFocusTo = options?.returnFocusTo ?? undefined;
    this.cancelPendingTransition();
    this.finishVirtualClose();
    if (this.disabled || this.triggerExpanded()) return Promise.resolve();
    if (this.open) {
      if (returnFocusTo) {
        this.callReturnFocusTo = returnFocusTo;
        if (this.overlayHandle?.isActive()) this.overlayHandle.updateRestoreFocusTo(this.restoreFocusTarget());
      }
      return this.disclosure.show();
    }
    const restore = this.keepOpenTarget();
    if (returnFocusTo) this.callReturnFocusTo = returnFocusTo;
    const opening = this.disclosure.show(() => this.triggerExpanded());
    restore();
    return opening;
  }

  /** Close immediately, bypassing `hide-delay`. */
  hide(options?: { restoreFocus?: boolean | undefined }): Promise<void> {
    const restoreFocus = options?.restoreFocus;
    this.cancelPendingTransition();
    return this.disclosure.hide(() => {
      this.restoreFocusOnClose = restoreFocus ?? this.returnsVirtualFocus;
    });
  }

  private forceClose(): Promise<void> {
    this.cancelPendingTransition();
    return this.disclosure.forceClose();
  }

  private applyOpenState(next: boolean): void {
    const old = this._open;
    this._open = next;
    if (!next) {
      this.contentController.cancelShadowContentScan();
      this.placementPending = false;
      this.openedByPointer = false;
      // Only for the opening that ends here. Its overlay keeps the focus target it was given.
      this.virtualAnchor = undefined;
      this.callReturnFocusTo = undefined;
    }
    this.requestUpdate('open', old);
  }

  private readonly disclosure = new AnchoredDisclosureController({
    host: this,
    isOpen: () => this._open,
    mustClose: () => this.disabled,
    setOpen: (value) => this.applyOpenState(value),
    emit: (name, cancelable) =>
      name === 'lr-show' || name === 'lr-hide'
        ? this.emit(name, null, { cancelable }).defaultPrevented
        : this.emit(name).defaultPrevented,
    popup: () => this.renderRoot.querySelector<HTMLElement>('[part~="popup"]'),
    readyToShow: async (isCurrent) => {
      const positioned = await waitForDeferredPlacement(() => this.cleanup);
      return isCurrent() && positioned && this.anchorPositioned && !this.placementPending;
    },
    animate: (showing, popup) =>
      animateRegistered(this, popup, `tooltip.${showing ? 'show' : 'hide'}`, () => this.effectiveDirection, {
        keyframes: showing ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }],
        durationProperties: ['--lr-transition-fast', '--lr-duration-fast'],
        easingProperties: ['--lr-easing-standard'],
      }),
    afterHide: () => {
      this.popupHidden = true;
    },
  });

  private resolveAnchor(): Element | VirtualAnchor | null {
    return resolveOverlayAnchor(this, {
      virtualAnchor: this.virtualAnchor,
      anchor: this.anchor,
      for: this.for,
      trigger: this.triggerElement,
    });
  }

  private position(): void {
    this.cleanup?.();
    this.cleanup = undefined;
    const popup = this.renderRoot.querySelector('[part~="popup"]') as HTMLElement | null;
    const arrowElement = this.renderRoot.querySelector('[part~="arrow"]') as HTMLElement | null;
    const anchor = this.resolveAnchor();
    if (!this.open || !anchor || !popup) {
      this.sameTurnPlacement = false;
      this.positionedAnchor = undefined;
      this.anchorPositioned = false;
      this.placementPending = false;
      return;
    }
    if (anchor !== this.positionedAnchor) {
      this.anchorPositioned = false;
    }
    const arrowPadding = Math.max(0, finiteNumber(this.arrowPadding, 0));
    this.placementPending = true;
    this.placedTopLayer = syncTopLayerRelease(popup, this.placedTopLayer, this.topLayer);
    const direction = this.isDirectionSensitive
      ? (this.positioningDirection ?? this.effectiveDirection)
      : 'ltr';
    const strategy =
      this.pendingPositioningStrategy ??
      resolveEffectivePositioningStrategy(this, this.strategy.authored, 'absolute');
    this.pendingPositioningStrategy = undefined;
    const operation = place(anchor, popup, {
      placement: rtlAwarePlacement(this.placement, this, direction),
      ...topLayerPlacement(this.topLayer, strategy),
      concealWhenLoaded: !this.sameTurnPlacement,
      offset: finiteNumber(this.distance, DEFAULT_DISTANCE),
      skidding: finiteNumber(this.skidding, 0),
      arrow: this.rendersArrow && arrowElement ? arrowElement : undefined,
      arrowPadding,
      onPlaced: ({ placement, arrow }) => {
        // Measure overflow before toggling `[data-hidden]`/`[data-placing]` or arrow insets so
        // `scrollHeight`/`clientHeight` read from the layout Floating UI just computed.
        syncTooltipOverflowState(popup, this.rendersArrow);
        this.placementPending = false;
        this.positionedAnchor = anchor;
        this.anchorPositioned = true;
        const side = applyOverlayArrow(arrowElement, {
          placement,
          coords: arrow,
          enabled: this.rendersArrow,
          arrowPlacement: this.arrowPlacement,
          arrowPadding,
          rtl:
            this.isDirectionSensitive &&
            (this.positioningDirection ?? this.effectiveDirection) === 'rtl',
          sizeProperty: '--arrow-size',
          fallbackSizeProperty: '--lr-tooltip-arrow-size',
        });
        const previousSide = this.resolvedSide;
        this.resolvedSide = side;
        if (this.rendersArrow && side !== previousSide) this.requestUpdate('resolvedSide', previousSide);
      },
    });
    this.cleanup = operation;
    void operation.ready.then((positioned) => {
      if (!positioned && this.cleanup === operation && this.open) {
        this.restoreFocusOnClose = safelyComposedContains(this, activeFocusFromHost(this));
        void this.forceClose();
      }
    });
  }

  private triggerExpanded(resolvedOverlayTrigger?: HTMLElement | null): boolean {
    const trigger = this.triggerElement;
    if (!trigger) return false;
    if (attributeOf(trigger, 'aria-expanded') === 'true') return true;
    const overlayTrigger =
      resolvedOverlayTrigger !== undefined
        ? resolvedOverlayTrigger
        : this.triggerObserver.resolveCached(trigger, resolveOverlayAccessibleTrigger);
    return overlayTrigger !== null && attributeOf(overlayTrigger, 'aria-expanded') === 'true';
  }

  private syncTriggerA11y(): void {
    const trigger = this.triggerElement ?? null;
    const proxy = this.contentController.proxy;
    const contribution = {
      labels: proxy && this.labelMode === 'label' ? [proxy] : [],
      descriptions:
        proxy && this.labelMode === 'description' && (this.open || this.focusDescribesTrigger) ? [proxy] : [],
    };
    const observe =
      this.open ||
      this.delayTimer.pendingDirection === 'show' ||
      contribution.labels.length > 0 ||
      contribution.descriptions.length > 0;
    const restoresFocus = this.open && this.overlayHandle?.isActive() === true && !this.virtualAnchor;
    if (!observe && !restoresFocus) {
      // At rest nothing refers to the control inside the trigger, and finding it reads its styles.
      this.releaseTriggerA11y();
      return;
    }
    const overlayTrigger = trigger
      ? this.triggerObserver.resolveCached(trigger, resolveOverlayAccessibleTrigger)
      : null;
    if ((this.open || this.delayTimer.pendingDirection === 'show') && this.triggerExpanded(overlayTrigger)) {
      if (this.open) void this.forceClose();
      else this.cancelPendingTransition();
    }
    if (this.triggerAria) this.triggerAria.update(trigger, contribution);
    else this.triggerAria = acquireAriaOwnership(trigger, contribution);

    const accessibleTrigger = this.resolveAccessibleForTrigger(trigger, overlayTrigger);
    this.triggerObserver.observe(observe ? trigger : null, observe && trigger ? overlayTrigger : accessibleTrigger);
    const distinctAccessibleTrigger = accessibleTrigger !== trigger ? accessibleTrigger : null;
    if (this.accessibleTriggerAria) {
      this.accessibleTriggerAria.update(distinctAccessibleTrigger, contribution);
    } else {
      this.accessibleTriggerAria = acquireAriaOwnership(distinctAccessibleTrigger, contribution);
    }
    if (restoresFocus) this.overlayHandle?.updateRestoreFocusTo(this.restoreFocusTarget());
  }

  private resolveAccessibleForTrigger(
    trigger: HTMLElement | null,
    overlayTrigger?: HTMLElement | null,
  ): HTMLElement | null {
    if (!trigger) return null;
    if (this.labelMode !== 'label' && (hasAttributeOf(trigger, 'tabindex') || trigger.tabIndex >= 0)) {
      return trigger;
    }
    return overlayTrigger !== undefined
      ? overlayTrigger
      : this.triggerObserver.resolveCached(trigger, resolveOverlayAccessibleTrigger);
  }

  private get accessibleTrigger(): HTMLElement | null {
    return this.resolveAccessibleForTrigger(this.triggerElement ?? null);
  }

  private releaseTriggerA11y(): void {
    this.triggerObserver.release();
    this.accessibleTriggerAria?.release();
    this.accessibleTriggerAria = undefined;
    this.triggerAria?.release();
    this.triggerAria = undefined;
  }

  private leftWhileRequesting = false;

  /** A listener of `lr-show` or `lr-hide` that moves focus or clicks does not ask to open or close. An
   *  interaction that ended during `lr-show` closes what it opened, since nothing else would. */
  private followInteraction(next: boolean): void {
    if (this.disclosure.requesting) return;
    if (!next) {
      void this.hide();
      return;
    }
    this.leftWhileRequesting = false;
    void this.show();
    if (this._open && this.leftWhileRequesting) this.requestTransition(false);
  }

  private requestTransition(next: boolean): void {
    this.cancelPendingTransition();
    if (this.disclosure.requesting) {
      this.leftWhileRequesting = !next;
      return;
    }
    if (this.disabled || (next && this.triggerExpanded())) return;
    const delay = this.interactionDelay(next);
    if (delay <= 0) {
      this.followInteraction(next);
      return;
    }
    const view = this.ownerDocument.defaultView;
    if (!view) return;
    this.delayTimer.schedule(view, delay, next ? 'show' : 'hide', () => { this.followInteraction(next); });
    if (next) this.syncTriggerA11y();
  }

  private interactionDelay(showing: boolean): number {
    const value = showing ? this.showDelay : this.hideDelay;
    const fallback = showing ? DEFAULT_SHOW_DELAY : DEFAULT_HIDE_DELAY;
    const attribute = showing ? 'show-delay' : 'hide-delay';
    if (this.hasAttribute(attribute) || value !== fallback) return finiteDuration(value, fallback);
    const property = showing ? '--show-delay' : '--hide-delay';
    const raw = this.ownerDocument.defaultView?.getComputedStyle(this).getPropertyValue(property).trim() ?? '';
    const token = parseCssTimeToken(raw);
    return token && !token.rest ? finiteDuration(token.ms, fallback) : fallback;
  }

  private cancelPendingTransition(): void {
    this.delayTimer.cancel();
  }

  private bindTrigger(trigger: HTMLElement): void {
    trigger.addEventListener('mouseenter', this.onEnter);
    trigger.addEventListener('mouseleave', this.onLeave);
    trigger.addEventListener('focusin', this.onEnter);
    trigger.addEventListener('focusout', this.onLeave);
    this.syncClickListeners(trigger);
  }

  /** Only a `click` trigger reacts to a press, so only then is the element listened to for one. */
  private syncClickListeners(trigger: HTMLElement): void {
    const change = this.opensOn('click') ? 'addEventListener' : 'removeEventListener';
    trigger[change]('click', this.onTriggerClick);
    trigger[change]('pointerdown', this.onTriggerPointerDown as EventListener);
    trigger[change]('pointercancel', this.onTriggerPointerCancel);
    trigger[change]('contextmenu', this.onTriggerPointerCancel);
  }

  private unbindTrigger(trigger: HTMLElement): void {
    trigger.removeEventListener('mouseenter', this.onEnter);
    trigger.removeEventListener('mouseleave', this.onLeave);
    trigger.removeEventListener('focusin', this.onEnter);
    trigger.removeEventListener('focusout', this.onLeave);
    trigger.removeEventListener('click', this.onTriggerClick);
    trigger.removeEventListener('pointerdown', this.onTriggerPointerDown);
    trigger.removeEventListener('pointercancel', this.onTriggerPointerCancel);
    trigger.removeEventListener('contextmenu', this.onTriggerPointerCancel);
    this.touchActivation = undefined;
    this.endFocusDescription();
  }

  /** The focus no longer needs the content as a description, so a closed tooltip stops watching it. */
  private endFocusDescription(): void {
    if (!this.focusDescribesTrigger) return;
    this.focusDescribesTrigger = false;
    this.contentController.resyncObservation();
  }

  private isTriggerHeld(trigger: HTMLElement): boolean {
    if (isHovered(trigger)) return true;
    const active = activeFocusFromHost(this);
    return safelyComposedContains(trigger, active);
  }

  /** Whether the pointer or the focus is on the trigger and opens the tooltip there. */
  private triggerHoldsOpen(): boolean {
    const trigger = this.triggerElement;
    if (!trigger) return false;
    return (this.opensOn('hover') && isHovered(trigger)) ||
      (this.opensOn('focus') && safelyComposedContains(trigger, activeFocusFromHost(this)));
  }

  private adoptTrigger(next: HTMLElement | undefined): void {
    if (next === this.triggerElement) {
      this.syncTriggerA11y();
      return;
    }
    const hadTrigger = this.triggerElement !== undefined;
    this.cancelPendingTransition();
    if (this.triggerElement) this.unbindTrigger(this.triggerElement);
    this.triggerElement = next;
    if (!this.triggerElement) {
      this.syncTriggerA11y();
      if (hadTrigger && this.open && !this.resolveAnchor()) void this.forceClose();
      return;
    }
    this.bindTrigger(this.triggerElement);
    this.syncTriggerA11y();
    if (hadTrigger && this._open && this.openedByPointer && !this.isTriggerHeld(this.triggerElement)) {
      void this.forceClose();
    }
    if (this.open && !this.positionAfterUpdate) this.position();
    if (this.open && this.interactiveContent) this.activateTooltipOverlay();
  }

  private onTriggerSlotChange = (event: Event): void => {
    this.syncNamedTriggerMode();
    const slot = event.currentTarget as HTMLSlotElement;
    this.slottedTriggerElement = slot.assignedElements({ flatten: true })[0] as HTMLElement | undefined;
    this.syncInteractionTrigger();
  };

  private onEnter = (event: Event): void => {
    if (this.disabled) return;
    if (event.type === 'focusin') {
      if (this.opensOn('focus')) this.focusDescribesTrigger = true;
      this.updateInteractiveContent();
      this.syncTriggerA11y();
      if (this.suppressTriggerFocusOpen || !this.opensOn('focus')) return;
      if (!isKeyboardFocusEvent(event)) return;
    } else {
      this.syncTriggerA11y();
      if (!this.opensOn('hover')) return;
      this.openedByPointer = true;
    }
    this.requestTransition(true);
  };

  private onLeave = (event: Event): void => {
    if (event.type === 'focusout' ? !this.opensOn('focus') : !this.opensOn('hover')) return;
    const next = (event as FocusEvent | MouseEvent).relatedTarget;
    if (this.triggerElement && safelyComposedContains(this.triggerElement, next)) return;
    if (event.type === 'focusout') {
      this.endFocusDescription();
      this.syncTriggerA11y();
    }
    if (
      this.interactiveContent
        ? this.isPopupTarget(next) || this.retainsPopupInteraction(event)
        : event.type === 'mouseleave'
          ? this.isPopupTarget(next)
          // The pointer still holds what it opens, wherever a listener of `lr-show` moves the focus.
          : this.disclosure.requesting && this.retainsPopupInteraction(event)
    ) {
      return;
    }
    this.requestTransition(false);
  };

  private onTriggerPointerDown = (event: PointerEvent): void => {
    this.touchActivation = event.pointerType === 'touch' ? { wasOpen: this._open } : undefined;
  };

  private onTriggerPointerCancel = (): void => {
    this.touchActivation = undefined;
  };

  private onTriggerClick = (): void => {
    const touch = this.touchActivation;
    this.touchActivation = undefined;
    if (this.disabled) return;
    if (!this.opensOn('click') || this.disclosure.requesting) return;
    this.syncTriggerA11y();
    // Unlike hover and focus, a click does not end, so moving the focus does not undo it.
    if ((touch !== undefined && !touch.wasOpen) || !this._open) void this.show();
    else void this.hide();
  };

  private onPopupEnter = (event: Event): void => {
    if (this.isManual) return;
    if (
      event.type === 'mouseenter'
        ? !this.opensOn('hover')
        : !this._open && !this.opensOn('focus') && !this.opensOn('hover')
    ) {
      return;
    }
    if (!this.interactiveContent) {
      if (
        event.type === 'mouseenter' &&
        this.opensOn('hover') &&
        this._open &&
        this.delayTimer.pendingDirection === 'hide'
      ) {
        this.cancelPendingTransition();
      }
      return;
    }
    this.cancelPendingTransition();
    this.followInteraction(true);
  };

  private onPopupLeave = (event: Event): void => {
    if (this.isManual) return;
    if (!this.interactiveContent && (event.type !== 'mouseleave' || !this.opensOn('hover') || !this._open)) {
      return;
    }
    if (
      event.type === 'mouseleave'
        ? !this.opensOn('hover')
        : !this.opensOn('focus') && !this.opensOn('hover')
    ) {
      return;
    }
    if (this.interactiveContent && this.retainsPopupInteraction(event)) return;
    const next = (event as FocusEvent | MouseEvent).relatedTarget;
    if (
      (this.triggerElement && safelyComposedContains(this.triggerElement, next)) ||
      this.isPopupTarget(next)
    ) {
      return;
    }
    this.requestTransition(false);
  };

  private retainsPopupInteraction(event: Event): boolean {
    if (event.type === 'mouseleave') return this.isPopupTarget(activeFocusFromHost(this));
    return (
      this.opensOn('hover') &&
      (isHovered(this.triggerElement) || this.renderRoot.querySelector('[part~="popup"]:hover') !== null)
    );
  }

  private isPopupTarget(target: EventTarget | null): boolean {
    const slot = this.activeContentSlot;
    const popup = this.renderRoot.querySelector<HTMLElement>('[part~="popup"]');
    return (
      (popup !== null && safelyComposedContains(popup, target)) ||
      slot?.assignedElements({ flatten: true }).some((root) => safelyComposedContains(root, target)) === true
    );
  }

  override render(): TemplateResult {
    const popupLabel = hostAriaLabel(this) ?? (this.interactiveContent ? this.localize('popover') : nothing);
    const popupEnter = this.popupHidden ? nothing : this.onPopupEnter;
    const popupLeave = this.popupHidden ? nothing : this.onPopupLeave;
    // Bound flush, so no indentation renders under an inherited `pre` or `pre-wrap`.
    return html`<span part="trigger"
        >${this.namedTriggerMode
          ? html`<slot name="trigger" @slotchange=${this.onTriggerSlotChange}></slot>`
          : html`<slot @slotchange=${this.onTriggerSlotChange}></slot>`}</span
      ><slot name="__lr-tooltip-description" hidden></slot
      ><div id=${this.tooltipId} part="popup base tooltip base__popup tooltip__popup" role=${this.interactiveContent ? 'dialog' : 'tooltip'}
        aria-label=${popupLabel}
        ?hidden=${this.popupHidden}
        ?data-hidden=${live(!this.open || !this.anchorPositioned)}
        ?data-placing=${live(this.open && !this.anchorPositioned && this.sameTurnPlacement)}
        ?data-has-arrow=${this.rendersArrow}
        @mouseenter=${popupEnter} @mouseleave=${popupLeave}
        @focusin=${popupEnter} @focusout=${popupLeave}
        ><span part="body" tabindex=${this.rendersArrow && !this.interactiveContent ? '-1' : nothing}
          >${this.namedTriggerMode
            ? html`<slot @slotchange=${this.contentController.onContentSlotChange}>${this.content}</slot>`
            : html`<slot name="content" @slotchange=${this.contentController.onContentSlotChange}>${this.content}</slot>`}${this.blankContentAssignment ? this.content : nothing}</span
        >${this.rendersArrow
          ? html`<span part="arrow base__arrow tooltip__arrow arrow-${this.resolvedSide}"></span>`
          : nothing}</div>`;
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-tooltip': LyraTooltip; } }
