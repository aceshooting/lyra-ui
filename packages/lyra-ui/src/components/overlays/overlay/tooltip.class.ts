import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { AnchoredDisclosureController } from '../../../internal/anchored-disclosure-controller.js';
import {
  html,
  nothing,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { property, state } from 'lit/decorators.js';
import type { Placement } from '@floating-ui/dom';
import { LyraElement } from '../../../internal/lyra-element.js';
import {
  isAccessibilitySubtreeExcluded,
  isAccessibilityVisibilityHidden,
  nextId,
} from '../../../internal/a11y.js';
import { resolveAccessibleTrigger } from '../../../internal/accessible-trigger.js';
import {
  acquireAriaOwnership,
  type AriaOwnershipLease,
} from '../../../internal/aria-ownership.js';
import { resolveFocusReturnTarget, type FocusReturnTarget } from '../../../internal/deferred-focus-return.js';
import { isActionableElement, isComposedFocusAvailable } from '../../../internal/focus-navigation.js';
import { imageMapImageFor } from '../../../internal/dom-guards.js';
import {
  deferredPlaceReady as place,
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
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';
import { composedParentElement, deepActiveElementIn } from '../../../internal/active-element.js';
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
import { PositioningStrategyState, positioningStrategyConverter, resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import {
  activateNonmodalOverlay,
  composedContains,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { animateRegistered } from '../../../internal/registered-animation.js';
import { subscribeInheritedAttributes } from '../../../internal/inherited-attribute-hub.js';
import {
  accessibleTextRecordsMatter,
  bindAccessibleTextObserver,
  labelReferenceRecordsMatter,
  composedAccessibilityTextResult,
  type AccessibilityElementState,
} from '../../../internal/accessibility-visibility.js';
import { applyOverlayArrow, type LyraArrowPlacement } from './overlay-arrow.js';
import {
  normalizeVirtualRect,
  OverlayAnchorIdentity,
  OverlayDelayTimer,
  resolveOverlayAnchor,
  resolveOverlayAccessibleTrigger,
  resolveOverlayInteractionTrigger,
  type OverlayVirtualRect,
} from '../../../internal/overlay-shared.js';
import { tooltipStyles } from './overlay.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_popover } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Default delay (ms) before an interaction opens the tooltip. */
const DEFAULT_SHOW_DELAY = 150;
/** Default delay (ms) before an interaction closes it again — none, so leaving is immediate. */
const DEFAULT_HIDE_DELAY = 0;
/** Default anchor-offset distance (px), passed to Floating UI's `offset()` middleware -- same
 *  semantics as `<lr-popover>.distance` (both wrap the same `place()`/`offset()` middleware). */
const DEFAULT_DISTANCE = 8;
/** `attachShadow()` itself is not observable. A short grace window catches custom elements that
 * attach an open root during upgrade/initialization without polling forever when a legitimate
 * custom element intentionally remains in the light DOM. */
const MAX_SHADOW_CONTENT_SCAN_FRAMES = 4;

/** A partial DOM can report a structural lookalike from `activeElement`. The composed-parent walk
 * behind `composedContains()` requires a native Element, so contain failed brand checks here. */
function safelyComposedContains(container: Element, candidate: unknown): boolean {
  try {
    return (
      (candidate as Partial<Node> | null)?.nodeType === 1 &&
      composedContains(container, candidate as Element)
    );
  } catch {
    return false;
  }
}

/** Detached or not-yet-laid-out nodes can throw on `matches(':hover')` in some engines. */
function isHovered(element: Element | null | undefined): boolean {
  if (!element) return false;
  try {
    return element.matches(':hover');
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

const BLANK_TEXT = /^[ \t\n\f\r]*$/;

/** Template whitespace between slotted elements: a text node holding only ASCII whitespace. */
function isBlankText(node: Node): boolean {
  return node.nodeType === Node.TEXT_NODE && BLANK_TEXT.test((node as Text).data);
}

type TooltipContentSnapshot = {
  actionable: boolean;
  /** The slot has assigned nodes other than whitespace-only text. */
  assigned: boolean;
  /** The slot has assigned nodes, all of them whitespace-only text. */
  blank: boolean;
  awaitingShadowRoot: boolean;
  labelReferenceRoots: Set<Document | ShadowRoot>;
  labelReferenceIds: Set<string>;
  referencedElements: Set<Element>;
  text: string;
  externalRoots: Set<Node>;
  shadowRoots: Set<ShadowRoot>;
  forwardingSlots: Set<HTMLSlotElement>;
  composedAncestors: Set<Element>;
};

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
 *   `<lr-popover>`'s own `@slot trigger` -- `wa-tooltip` has no trigger slot of its own (its real
 *   anchor mechanism is the `for` attribute plus the unrelated `trigger` activation-mode
 *   attribute, both implemented below).
 * @slot - Web Awesome shape: tooltip content, its only slot; Shoelace shape: the trigger when no
 *   named trigger is present.
 * @slot content - Shoelace shape: tooltip content when the default slot owns the trigger.
 * @event lr-show - The tooltip is about to open. Cancelable — `preventDefault()` keeps it closed.
 * @event lr-after-show - The tooltip is open and its transition has finished.
 * @event lr-hide - The tooltip is about to close. Cancelable — `preventDefault()` keeps it open.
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
 * @cssprop [--arrow-size=var(--lr-tooltip-arrow-size,var(--lr-size-0-375rem))] - Half-width of the
 * arrow square.
 * @cssprop --lr-tooltip-arrow-size - Retained Lyra fallback for `--arrow-size`.
 * @cssprop [--show-delay=150ms] - Interaction show delay when `show-delay` is not explicit.
 * @cssprop [--hide-delay=0ms] - Interaction hide delay when `hide-delay` is not explicit.
 * @cssprop --lr-overlay-surface - Shared floating-surface fill. Advertised here because this tag's
 *   rules live in the stylesheet module `lr-popover` also composes; a tooltip bubble is a
 *   high-contrast label, not a panel, so it paints from `--lr-tooltip-bg` and is
 *   deliberately outside the overlay-surface family.
 * @cssprop --lr-overlay-border - Shared floating-surface edge colour. Same deliberate exclusion as
 *   `--lr-overlay-surface` above: the bubble draws no border.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-xs)] - Tooltip corner radius.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Tooltip shadow.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for
 *   {@link positioningStrategy}/`hoist`, read from computed style when the bubble is
 *   (re)positioned. Set it once on `:root`, a theme, or one clipping ancestor to change every
 *   unset tooltip beneath it instead of authoring `positioning-strategy`/`hoist` on each instance;
 *   an explicit value on the instance always wins over it.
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
  /** Whether the tooltip is open. Assigning it runs the full `lr-show`/`lr-hide` lifecycle;
   *  assigning `false` also cancels a delayed open that has not fired yet.
   *  @default false */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const normalized = Boolean(next);
    // An explicit close always cancels a pending delayed open, even when the tooltip is already
    // closed -- otherwise the timer fires afterwards and reopens it behind the caller's back.
    if (!normalized) this.cancelPendingTransition();
    if (normalized === this._open) return;
    if (!this.hasUpdated) {
      this.applyOpenState(normalized);
      return;
    }
    if (normalized) void this.show();
    else void this.hide();
  }
  /**
   * Space-separated interaction list: any of `hover`, `focus`, `click`, `manual`. `manual` (or an
   * empty list) leaves the tooltip entirely under programmatic control. `focus` means keyboard
   * focus: the focused element must match `:focus-visible` and the last input must not have been
   * a pointer press. Pointer, touch and scripted focus that follows them do not open it, but any
   * focus inside the trigger still wires its description; use `show()` for scripted reveals. This
   * narrows `wa-tooltip`/`sl-tooltip` focus activation deliberately, following the WAI-ARIA
   * tooltip pattern.
   */
  @property({ converter: declaredDefaultConverter('hover focus') }) trigger = 'hover focus';
  private _labelMode: LyraTooltipLabelMode = 'description';
  /** Relationship between the trigger and tooltip text. The default describes an open or focused
   * trigger. `label` names the trigger even while closed, and `none` leaves its ARIA untouched.
   * @default 'description' */
  @property({ attribute: 'label-mode', converter: TOOLTIP_LABEL_MODE })
  get labelMode(): LyraTooltipLabelMode {
    return this._labelMode;
  }
  set labelMode(next: LyraTooltipLabelMode) {
    this._labelMode = TOOLTIP_LABEL_MODE.normalize(next);
  }
  /** Equivalent to including `manual` in `trigger`; kept because it reads better as a boolean
   *  attribute on a tooltip that is only ever driven from script. */
  @property({ type: Boolean }) manual = false;
  /** Delay (ms) before an interaction opens the tooltip. NaN/negative/oversized all normalize
   *  through `finiteDuration`. */
  @property({ converter: blankNumberConverter(150), attribute: 'show-delay' }) showDelay = 150;
  /** Delay (ms) before an interaction closes the tooltip again. `0` by default, so leaving the
   *  trigger closes it at once. */
  @property({ converter: blankNumberConverter(0), attribute: 'hide-delay' }) hideDelay = 0;
  /** Preferred side and alignment of the tooltip relative to its anchor; flips when space is short and mirrors under RTL. Defaults to `top`. */
  @property({ reflect: true, converter: declaredDefaultConverter('top') })
  placement: Placement = 'top';
  /** Anchor-offset distance (px) passed to Floating UI's `offset()` middleware -- identical
   *  semantics to `<lr-popover>.distance` (can legitimately be negative for overlap). */
  @property({ converter: blankNumberConverter(8) }) distance = 8;
  /** Offset along the anchor's edge, in pixels — Floating UI's cross-axis offset. */
  @property({ converter: blankNumberConverter(0) }) skidding = 0;
  private _for = '';
  /**
   * Id of an element elsewhere in this tooltip's own root. It participates in positioning behind
   * a direct `.anchor`; when it resolves to a live HTML element and no trigger is slotted, that
   * element also owns the configured interactions and label-mode relationship. A slotted trigger wins
   * interaction ownership, while `showAt()` wins positioning and suppresses every DOM owner.
   */
  @property({ reflect: true, converter: omittedEmptyStringConverter })
  get for(): string {
    return this._for;
  }
  set for(next: string | null) {
    this._for = next ?? '';
  }
  /** Positioning-only element anchor. Takes precedence over `for` and the interaction owner, but
   *  never receives interaction listeners or generated ARIA. */
  @property({ attribute: false }) anchor: Element | null = null;
  /** Prevents interaction/programmatic opening and closes an open tooltip. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  private readonly strategy = new PositioningStrategyState(this);
  /**
   * CSS positioning scheme the popup is laid out with -- the same property, spelled the same way,
   * as on `<lr-popover>`, `<lr-dropdown>` and `<lr-select>`. `absolute` (this component's mirrored
   * default) positions against the nearest containing block and scrolls with it; `fixed` positions
   * against the viewport and escapes most clipping ancestors, and escapes transformed, filtered or
   * contained ancestors by promoting the popup into the browser top layer where the native Popover
   * API exists (otherwise, as before, such an ancestor contains and clips it). An unsupported
   * value resolves back
   * to the default. Changes apply live while open.
   * This property reports only the instance's own authored value (or the mirrored default); the
   * popup is actually placed with the `--lr-positioning-strategy` cascading custom property
   * honored ahead of that default when the instance itself sets nothing -- see that `@cssprop`.
   * @default 'absolute'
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
   * Retained boolean alias of {@link positioningStrategy}: `hoist` is exactly
   * `positioningStrategy === 'fixed'`, and writing either spelling updates the other so the two
   * attributes can never disagree in the DOM. It is this component's established name (and
   * Shoelace's own spelling on `sl-tooltip`), so it keeps working indefinitely; prefer
   * `positioning-strategy` in new code, which reads the same on every anchored surface.
   * @default false
   */
  @property({ type: Boolean, reflect: true })
  get hoist(): boolean {
    return this.strategy.hoist;
  }
  set hoist(next: boolean) {
    this.strategy.setHoist(next);
  }
  /**
   * Shows the open bubble in the browser top layer wherever the native Popover API exists, so it
   * paints above every page layer whatever the stacking contexts around it. Use it inside a fixed
   * or sticky header, toolbar or rail with its own `z-index` that a sibling surface stacked higher
   * would otherwise cover: such an ancestor is only a stacking context, not a containing block, so
   * the automatic top-layer escape never applies, and no `z-index` on the bubble can lift it out
   * of that ancestor's context. While set, the bubble is placed with the `fixed` strategy whatever
   * `positioning-strategy` resolves to; no DOM node moves, so anchoring, RTL placement, focus,
   * Escape and the show/hide transition are unchanged. It stays promoted through its hide
   * transition and leaves the top layer once it settles closed. Stacking contexts are deliberately
   * not detected automatically. Without native Popover API support the bubble keeps its ordinary
   * `z-index` stacking. Same contract as `<lr-popover>`'s `top-layer`. Changes apply live while
   * open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Whether the last placement forced the top layer, so turning `topLayer` off demotes. */
  private placedTopLayer?: boolean;
  /** Suppresses the arrow that otherwise points at the anchor. */
  @property({ type: Boolean, attribute: 'without-arrow', reflect: true }) withoutArrow = false;
  /** Where the arrow sits along the popup's edge. `anchor` tracks the anchor's centre. */
  @property({ attribute: 'arrow-placement', converter: declaredDefaultConverter('anchor') })
  arrowPlacement: LyraArrowPlacement = 'anchor';
  /** Keeps the arrow this far from the popup's corners, in pixels. */
  @property({ converter: blankNumberConverter(0), attribute: 'arrow-padding' }) arrowPadding = 0;
  /** Lays the trigger out at full width, as on `lr-popover`: the host becomes a block box and the
   *  `trigger` part and the slotted trigger element stretch to the host's inline size, so a block
   *  trigger such as a card in a grid cell fills its column. Off by default, which keeps the
   *  `inline-block` trigger. Positioning is unaffected. */
  @property({ type: Boolean, attribute: 'full-width-trigger', reflect: true }) fullWidthTrigger = false;
  /** Plain-text tooltip content, painted when the active content slot carries nothing of its own.
   *  Whitespace-only text there (template indentation around a `slot="trigger"` element) counts as
   *  nothing, so this text still paints and describes the trigger. */
  @property() content = '';
  /** Accessible name for the tooltip and its trigger description; a host `aria-label` wins, and empty falls back to the tooltip content. */
  @property({ attribute: 'aria-label' }) accessibleLabel = '';
  /**
   * Persistent focus-return target for the closes that return focus -- Escape while focus is inside
   * actionable tooltip content, a forced close that strands focus inside it, and any close of a
   * `showAt()` tooltip -- for a tooltip whose trigger will not be the right place to land. It
   * replaces the slotted/`for` trigger as the target and also applies to `showAt()`; it writes no
   * ARIA on the element. A per-call `show()`/`showAt()` `options.returnFocusTo` wins over it for
   * that opening. A target that is disconnected, disabled, inert or otherwise unfocusable at close
   * falls back to the default target. Persists across close and reconnect.
   * Pass a callback to look up a replacement during focus return. A missing result uses the default.
   * @default null
   */
  @property({ attribute: false }) returnFocusTo: FocusReturnTarget | null = null;
  private readonly tooltipInternals = attachInternalsSafely(this);
  private triggerElement?: HTMLElement;
  private slottedTriggerElement?: HTMLElement;
  /** True when the default slot is tooltip content (WA mode). False only when an explicit
   * Shoelace content source makes the default slot unambiguously the trigger. */
  private namedTriggerMode = true;
  @state() private interactiveContent = false;
  /** True while the active content slot holds assigned nodes that are all whitespace-only text:
   * they suppress the slot's fallback, so `content` paints beside the slot instead. */
  @state() private blankContentAssignment = false;
  @state() private resolvedSide: 'top' | 'bottom' | 'left' | 'right' = 'top';
  @state() private anchorPositioned = false;
  /** Removes the settled-closed popup from layout (`[hidden]` -> `display:none`) so its stale
   *  placed coordinates and full content box stop contributing to whatever ancestor establishes
   *  its CSS containing block. Starts `true`, clears as soon as `open` becomes true -- before
   *  positioning runs, so the popup is still a real, measurable box -- and is set back only once
   *  the close transition has settled (`lr-after-hide`), preserving the existing visibility/
   *  opacity fade in the meantime. Mirrors `LyraSelect`'s `listboxHidden`. */
  @state() private popupHidden = true;
  private positionedAnchor?: Element | VirtualAnchor;
  private positioningDirection?: 'ltr' | 'rtl';
  private directionChanged = false;
  private readonly anchorIdentity = new OverlayAnchorIdentity();
  private triggerAria?: AriaOwnershipLease;
  private accessibleTriggerAria?: AriaOwnershipLease;
  private triggerTargetObserver?: MutationObserver;
  private triggerTargetUpgrades?: CustomElementUpgradeObserver;
  /** The virtual anchor set by `showAt()`, taking priority over `for`/`trigger` for positioning
   *  while set. Cleared whenever the tooltip closes, so a later `open = true` with no fresh
   *  `showAt()` call reverts to plain trigger-based behavior. */
  private virtualAnchor?: VirtualAnchor;
  /** The per-call `options.returnFocusTo` from the `show()` or `showAt()` call that opened (or
   *  last re-targeted) the tooltip, if any. Wins over the `returnFocusTo` property and is cleared
   *  whenever the tooltip closes -- see `restoreFocusTarget()`. */
  private callReturnFocusTo?: FocusReturnTarget;
  private cleanup?: DeferredOperationHandle;
  /** True only while the deferred runtime intentionally conceals an otherwise-open popup. */
  private placementPending = false;
  private readonly delayTimer = new OverlayDelayTimer();
  private restoreFocusOnClose = false;
  /** Focus restoration after Escape is synchronous. Suppress only that focus event so returning
   * to the trigger does not immediately reopen the tooltip; a later genuine focus still opens. */
  private suppressTriggerFocusOpen = false;
  /** True while the current open state was driven by the pointer (a `mouseenter` on the trigger)
   *  rather than by focus, click, or `manual`. Only a pointer-held tooltip has to be re-derived
   *  when the trigger element is swapped out from under it -- see `adoptTrigger`. */
  private openedByPointer = false;
  /** Set by a touch `pointerdown` on the trigger and consumed by the `click` that ends the same
   *  tap. A tap also fires compatibility mouse events, so a hover tooltip can already have opened
   *  before that click arrives; remembering whether it was open when the finger came down keeps
   *  one tap one opening instead of letting the click toggle it straight back closed. */
  private touchActivation?: { wasOpen: boolean };
  /** Registered with the shared overlay manager while a virtual-anchor or actionable tooltip is
   *  open, so Escape ownership and focus return remain topmost-stack-aware. */
  private overlayHandle?: OverlayHandle;
  private readonly tooltipId = nextId('tooltip');
  private readonly descriptionId = nextId('tooltip-description');
  private descriptionProxy?: HTMLSpanElement;
  private focusDescribesTrigger = false;
  private contentObserver?: MutationObserver;
  private contentSnapshot?: TooltipContentSnapshot;
  private triggerSyncGeneration = 0;
  private stopLabelReferenceIdentityObservation?: () => void;
  private readonly contentSlotListeners = new Set<HTMLSlotElement>();
  /** While an open tooltip contains a rootless custom element, rescan for a bounded initialization
   * grace period. Later observable content mutations start a fresh grace period. */
  private shadowContentScanFrame?: number;
  private shadowContentScanView?: Window;
  private shadowContentScanAttempts = 0;
  /** Set while `willUpdate()` rebinds a changed `for` owner: the update's own repositioning pass
   *  places the popup once, so the rebind does not place it a first time against the old render. */
  private positionAfterUpdate = false;

  private get rendersArrow(): boolean {
    return !this.withoutArrow;
  }

  private get activeContentSlot(): HTMLSlotElement | null {
    const selector = this.namedTriggerMode
      ? '[part~="body"] slot:not([name])'
      : '[part~="body"] slot[name="content"]';
    // The SSR hydration client can run connectedCallback before Lit assigns `renderRoot`. Prefer
    // an existing declarative shadow root in that window, and otherwise defer slot-derived work
    // until the first render/slotchange rather than dereferencing an uninitialized root.
    const root = this.renderRoot ?? this.shadowRoot;
    return root?.querySelector<HTMLSlotElement>(selector) ?? null;
  }

  private syncNamedTriggerMode(schedule = true): void {
    const children = Array.from(this.children);
    const hasNamedTrigger = children.some((child) => child.getAttribute('slot') === 'trigger');
    const hasShoelaceContent =
      (this.content ?? '').length > 0 ||
      this.hasAttribute('content') ||
      children.some((child) => child.getAttribute('slot') === 'content');
    // Once the default slot holds the Shoelace trigger, emptying `content` must not reclassify that
    // visible trigger as hidden tooltip content: only a named trigger or an external owner does.
    const next = hasNamedTrigger || (!hasShoelaceContent && (this.namedTriggerMode || Boolean(this.for || this.anchor)));
    if (next === this.namedTriggerMode) return;
    const old = this.namedTriggerMode;
    this.namedTriggerMode = next;
    if (schedule && this.hasUpdated) this.requestUpdate('namedTriggerMode', old);
  }

  /** The resolved interaction keywords. An empty list behaves like `manual`. */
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

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Resolving inherited CSS direction can flush layout. Read it when the popup needs placement.
    const direction = this.open ? this.effectiveDirection : this.positioningDirection;
    this.directionChanged = direction !== this.positioningDirection;
    this.positioningDirection = direction;
    this.syncNamedTriggerMode(false);
    if ((changed.has('manual') || changed.has('trigger')) && this.isManual) this.cancelPendingTransition();
    if ((changed.has('manual') || changed.has('trigger')) && this.focusDescribesTrigger && !this.opensOn('focus')) {
      this.focusDescribesTrigger = false;
      this.syncTriggerA11y();
    }
    if (changed.has('disabled') && this.disabled) {
      this.cancelPendingTransition();
      if (this.focusDescribesTrigger) {
        this.focusDescribesTrigger = false;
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
    // `anchorPositioned` gates `?data-hidden`, keeping the popup invisible until Floating UI has
    // actually placed it. Its close-path reset used to live in `updated()`, where flipping a
    // `@state` true -> false after the update completed scheduled a second, wasted render and
    // tripped Lit's change-in-update warning -- which `WTR_STRICT_CONSOLE=1` turns into a test
    // failure. It is a pure derivation of `open`, so it belongs here, before render. Nothing
    // visible changes: the same render already hides the popup via `!this.open`.
    if (changed.has('open') && !this.open) this.anchorPositioned = false;
    // `popupHidden` gates the settled-closed `[hidden]` attribute -- same reasoning as
    // `anchorPositioned` just above: derive it here, before render, rather than from `updated()`
    // (where select.class.ts's own equivalent `listboxHidden` clear lives), so unhiding a
    // newly-opened popup does not itself trip the change-in-update warning.
    if (changed.has('open') && this.open) this.popupHidden = false;
    // A closed description-mode tooltip skips content inspection, so classify the content (dialog
    // versus tooltip role, description text) before the open render rather than after it.
    if (changed.has('open') && this.open && this.hasUpdated && this.isConnected) this.updateInteractiveContent();
    // Entering or leaving `label` mode changes whether the content is observed at all.
    if (changed.has('labelMode') && this.hasUpdated && this.isConnected) {
      if (this.contentNeeded) this.updateInteractiveContent();
      else this.observeStructureOnly();
    }
    // A new anchor is likewise knowable before render: `position()`/`reposition()` runs from
    // `updated()` and clears this the moment it sees the anchor differs from the one it last placed
    // against, which flips the state after the update completed and buys a second render. Deriving
    // it here hides the popup in the *same* render that adopts the new anchor -- also the more
    // correct paint, since the old coordinates are already stale by then.
    if (changed.has('anchor') || changed.has('for')) this.anchorPositioned = false;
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
        // A virtual anchor has no DOM trigger to bind hover/focus/keydown listeners to (see
        // bindTrigger()) -- register with the shared, topmost-stack-aware overlay manager for that
        // path specifically while such a tooltip is open, so nested virtual-anchor popovers/
        // tooltips only close the topmost one on a single Escape press (instead of every instance
        // reacting to its own unscoped document-level listener), and clear the virtual-anchor
        // state on close so a later `open = true` with no fresh `showAt()` call reverts to plain
        // trigger-based behavior.
        if (this.open) {
          // Opened before its first render (an `open` attribute, or `open` set while that render
          // was still pending): the content slot exists only now, so classify the content once
          // this update settles instead of changing reactive state from inside `updated()`. Later
          // opens were classified in willUpdate(), so refreshing here changes nothing reactive.
          if (changed.get('open') === undefined) {
            void this.updateComplete.then(() => {
              if (this.open && this.isConnected) this.updateInteractiveContent();
            });
          } else {
            this.updateInteractiveContent();
          }
          if (this.isConnected && this.requiresOverlayManager) this.activateTooltipOverlay();
        } else {
          // `anchorPositioned` is reset in willUpdate(); `positionedAnchor` is not reactive.
          this.positionedAnchor = undefined;
          const restoreFocus = this.restoreFocusOnClose;
          this.suppressTriggerFocusOpen = restoreFocus;
          try {
            this.overlayHandle?.deactivate({ restoreFocus });
          } finally {
            this.suppressTriggerFocusOpen = false;
          }
          this.overlayHandle = undefined;
          this.restoreFocusOnClose = false;
          this.virtualAnchor = undefined;
          this.callReturnFocusTo = undefined;
          this.syncInteractionTrigger();
          if (this.contentSnapshot) this.bindContentObservation(this.contentSnapshot);
        }
      } else if (changed.has('interactiveContent') && this.open && this.isConnected) {
        this.activateTooltipOverlay();
      }
      this.syncTriggerA11y();
    }
    if (changed.has('labelMode')) this.syncTriggerA11y();
    if (changed.has('content') || changed.has('accessibleLabel')) this.updateDescriptionProxy();
  }
  override connectedCallback(): void {
    super.connectedCallback();
    const triggerSyncGeneration = ++this.triggerSyncGeneration;
    const triggerSyncDocument = this.ownerDocument;
    this.syncAnchorIdentityObservation();
    this.ensureDescriptionProxy();
    this.contentObserver?.disconnect();
    const MutationObserverCtor = this.ownerDocument.defaultView?.MutationObserver;
    this.contentObserver = MutationObserverCtor
      ? new MutationObserverCtor((records, observer) => {
          // A closed description-mode tooltip is not read by anything yet: it only tracks whether
          // it has a named trigger, and inspects its content when it opens or its trigger takes focus.
          if (!this.contentNeeded) {
            this.syncNamedTriggerMode();
            return;
          }
          if (!accessibleTextRecordsMatter(observer, records)) return;
          this.syncNamedTriggerMode();
          this.updateInteractiveContent();
        })
      : undefined;
    // The light-DOM description proxy is consumed while the tooltip is open, while its trigger has
    // focus, and always in `label` mode (it is then the trigger's accessible name). Connecting
    // runs one bounded content pass (the shared text walk caps nodes and characters), but only
    // those states keep content observers alive; a closed description-mode tooltip watches its
    // direct structure and inspects again when its trigger takes focus or it opens.
    this.updateInteractiveContent();
    this.syncInteractionTrigger();
    // A cross-document move can connect before the adopted shadow slot has redistributed. Refresh
    // from the live slot after this render instead of retaining a detached-realm trigger snapshot.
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
    // A reconnect (e.g. a drag-and-drop reparent keeping this same element
    // instance) fires disconnectedCallback then connectedCallback
    // synchronously with no update in between, so updated() never reruns to
    // notice `open` is still true -- restore the Floating UI positioner
    // subscription it dropped. The trigger's own listeners are untouched by
    // (dis)connect since they live on a light-DOM element the reconnect
    // doesn't move independently of this host.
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
    if (this.triggerElement) {
      this.unbindTrigger(this.triggerElement);
    }
    this.releaseTriggerA11y();
    this.focusDescribesTrigger = false;
    this.triggerElement = undefined;
    this.contentObserver?.disconnect();
    this.contentObserver = undefined;
    this.stopLabelReferenceIdentityObservation?.();
    this.stopLabelReferenceIdentityObservation = undefined;
    this.clearContentSlotListeners();
    this.cancelShadowContentScan();
    // A pending after-event must not announce a transition the detached element left behind.
    this.disclosure.reset();
    this.popupHidden = true;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.triggerSyncGeneration++;
    this.anchorIdentity.stop();
    // Every asynchronous primitive is paired with the Window that created it. Adoption normally
    // brackets this callback with disconnect/connect, but clearing the old realm here as well
    // keeps an explicitly adopted, still-detached instance from retaining observers or timers.
    this.cancelPendingTransition();
    this.cancelShadowContentScan();
    this.contentObserver?.disconnect();
    this.contentObserver = undefined;
    this.stopLabelReferenceIdentityObservation?.();
    this.stopLabelReferenceIdentityObservation = undefined;
    this.clearContentSlotListeners();
    this.releaseTriggerA11y();
  }
  private syncAnchorIdentityObservation(): void {
    this.anchorIdentity.stop();
    const directAnchor = this.open ? (this.anchor ?? undefined) : undefined;
    this.anchorIdentity.observe(this, directAnchor, this.for, () => this.anchor, (directAnchorRemoved) => {
      // An active relationship tracks changes inside its trigger separately.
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
  /** Registers a virtual-anchor or actionable tooltip with the shared overlay manager
   *  (`internal/overlay-manager.ts`) so Escape is routed only to the topmost overlay in the stack,
   *  instead of every open virtual-anchor popover/tooltip reacting to its own unscoped
   *  `document`-level keydown listener. Non-modal and non-focus-trapping: a virtual anchor has no
   *  DOM node to own focus, so background inerting and Tab trapping (both opt-in via `modal`/
   *  `trapFocus`) would be meaningless here -- only Escape ownership is needed. */
  private activateTooltipOverlay(): void {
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
    });
    // A hover tooltip must never steal focus, so initial focus is moved only when the content
    // explicitly asks for it.
    this.overlayHandle.focusAutofocus();
  }

  /**
   * The focus-return target handed to the overlay manager. Precedence: the per-call
   * `options.returnFocusTo` of `show()`/`showAt()`, then the `returnFocusTo` property, then the
   * default -- the accessible trigger for DOM anchors, nothing for a virtual anchor. An explicit
   * target is resolved at close: one that is disconnected, in another document, disabled, inert
   * or otherwise not focusable falls back to that default.
   */
  private restoreFocusTarget(): HTMLElement | null | (() => HTMLElement | null) {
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

  private shouldRestoreFocusAfterEscape(): boolean {
    if (this.virtualAnchor) return (this.callReturnFocusTo ?? this.returnFocusTo) != null;
    // The document reports only the outermost shadow host when focus sits inside a shadow root,
    // so read the innermost focused node before asking whether it lies within this tooltip.
    const active = deepActiveElementIn(this.ownerDocument);
    return safelyComposedContains(this, active);
  }

  private get requiresOverlayManager(): boolean {
    return this.open;
  }
  /**
   * Opens the tooltip anchored to an arbitrary rectangle instead of any DOM anchor -- for
   * anchoring to a graph node, a canvas pixel, a chart datum, or any other non-DOM location.
   * `width`/`height` default to `0` (a point). Positions exactly as `place()` would against a real
   * element (flip/shift/RTL all apply unchanged). Opens immediately, bypassing `show-delay` and
   * `trigger` (both are interaction-debounce concerns for a DOM trigger, not relevant to a
   * deliberate programmatic `showAt()` call).
   *
   * A virtual anchor has no DOM node, so `autoUpdate()` can't track it moving on its own -- call
   * `showAt()` again with fresh coordinates to re-anchor an already-open tooltip (e.g. on a graph
   * pan/zoom tick); the tooltip stays open across such a call, it does not toggle. Close it with
   * `hide()` or `open = false`. Pass `rect.contextElement` (a real, still-connected element near
   * the virtual point) when available so `autoUpdate()` has something to observe for
   * ancestor-scroll/resize tracking; omitting it still works, it just means only explicit
   * re-`showAt()` calls keep the tooltip anchored.
   *
   * While the virtual anchor is active, no slotted/`for` element owns interactions or generated
   * ARIA. A virtual anchor also has no `.focus()`. Escape returns focus to
   * `options.returnFocusTo` when
   * supplied, or skips focus-return entirely otherwise -- refocusing the right place after a
   * virtual anchor closes is the host's responsibility, since Lyra can't assume how e.g. a graph
   * node's own keyboard model wants focus back.
   * Non-finite coordinates or dimensions are ignored and leave the current open/anchor state
   * unchanged.
   */
  showAt(
    rect: OverlayVirtualRect,
    options?: { returnFocusTo?: FocusReturnTarget | null | undefined },
  ): void {
    const normalizedRect = normalizeVirtualRect(rect);
    if (!normalizedRect) return;
    const previousAnchor = this.virtualAnchor;
    const previousReturnFocusTo = this.callReturnFocusTo;
    this.virtualAnchor = virtualAnchorFromRect(normalizedRect);
    this.callReturnFocusTo = options?.returnFocusTo ?? undefined;
    this.syncInteractionTrigger();
    if (this.open) {
      this.activateTooltipOverlay();
      this.position();
      return;
    }
    void this.show();
    if (this.open) return;
    this.virtualAnchor = previousAnchor;
    this.callReturnFocusTo = previousReturnFocusTo;
    this.syncInteractionTrigger();
  }

  /** Open immediately, bypassing `show-delay` and whatever `trigger` allows. Emits `lr-show`
   *  first — vetoing it leaves the tooltip closed — then `lr-after-show`.
   *
   *  `options.returnFocusTo` names where a focus-returning close (see the `returnFocusTo`
   *  property) sends focus for this opening only. It writes no ARIA on that element, wins over
   *  the `returnFocusTo` property and is forgotten once the tooltip closes. Passed while already
   *  open, it re-targets the pending close. Omitted or `null`, nothing changes. */
  show(options?: { returnFocusTo?: FocusReturnTarget | null | undefined }): Promise<void> {
    const returnFocusTo = options?.returnFocusTo ?? undefined;
    this.cancelPendingTransition();
    if (this.disabled || this.triggerExpanded()) return Promise.resolve();
    if (this.open) {
      if (returnFocusTo) {
        this.callReturnFocusTo = returnFocusTo;
        if (this.overlayHandle?.isActive()) this.overlayHandle.updateRestoreFocusTo(this.restoreFocusTarget());
      }
      return this.disclosure.show();
    }
    if (!returnFocusTo) return this.disclosure.show();
    const previous = this.callReturnFocusTo;
    this.callReturnFocusTo = returnFocusTo;
    const opening = this.disclosure.show();
    if (!this.open) this.callReturnFocusTo = previous;
    return opening;
  }

  /** Close immediately, bypassing `hide-delay`. Emits `lr-hide` first — vetoing it leaves the
   *  tooltip open — then `lr-after-hide`. `restoreFocus` is used by the Escape path, which has to
   *  put focus back on the trigger it took it from. */
  hide(options?: { restoreFocus?: boolean | undefined }): Promise<void> {
    this.cancelPendingTransition();
    return this.disclosure.hide(() => {
      if (options?.restoreFocus) this.restoreFocusOnClose = true;
    });
  }

  /** Structural teardown cannot be vetoed: no open tooltip may remain after its final live
   * positioning anchor disappears. */
  private forceClose(): Promise<void> {
    this.cancelPendingTransition();
    return this.disclosure.forceClose();
  }

  private applyOpenState(next: boolean): void {
    const old = this._open;
    this._open = next;
    if (!next) {
      this.cancelShadowContentScan();
      this.placementPending = false;
    }
    // Reset here rather than in onLeave: every close path (hide(), Escape, forceClose(), a
    // vetoed reopen) funnels through this one assignment, so the flag can never outlive the
    // pointer interaction that set it.
    if (!next) this.openedByPointer = false;
    this.requestUpdate('open', old);
  }

  private readonly disclosure = new AnchoredDisclosureController({
    host: this,
    isOpen: () => this._open,
    setOpen: value => this.applyOpenState(value),
    emit: name => name === 'lr-show' || name === 'lr-hide'
      ? this.emit(name, null, { cancelable: true }).defaultPrevented
      : this.emit(name).defaultPrevented,
    popup: () => this.renderRoot.querySelector<HTMLElement>('[part~="popup"]'),
    readyToShow: async isCurrent => {
      const positioned = await waitForDeferredPlacement(() => this.cleanup);
      return isCurrent() && positioned && this.anchorPositioned && !this.placementPending;
    },
    animate: (showing, popup) => animateRegistered(this, popup, `tooltip.${showing ? 'show' : 'hide'}`, this.effectiveDirection, {
      keyframes: showing ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }],
      durationProperties: ['--lr-transition-fast', '--lr-duration-fast'],
      easingProperties: ['--lr-easing-standard'],
    }),
    afterHide: () => { this.popupHidden = true; },
  });

  /** Resolves what the popup is positioned against: an explicit virtual anchor first, then the
   *  direct `anchor`, then the `for` idref, then the slotted trigger. Shared with `<lr-popover>`,
   *  which resolves the identical chain. */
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
      this.positionedAnchor = undefined;
      this.anchorPositioned = false;
      this.placementPending = false;
      return;
    }
    if (anchor !== this.positionedAnchor) {
      this.anchorPositioned = false;
    }
    if (this.open && anchor && popup) {
      const arrowPadding = Math.max(0, finiteNumber(this.arrowPadding, 0));
      this.placementPending = true;
      this.placedTopLayer = syncTopLayerRelease(popup, this.placedTopLayer, this.topLayer);
      const operation = place(anchor, popup, {
        placement: rtlAwarePlacement(this.placement, this),
        ...topLayerPlacement(
          this.topLayer,
          resolveEffectivePositioningStrategy(this, this.strategy.authored, 'absolute'),
        ),
        offset: finiteNumber(this.distance, DEFAULT_DISTANCE),
        skidding: finiteNumber(this.skidding, 0),
        arrow: this.rendersArrow && arrowElement ? arrowElement : undefined,
        arrowPadding,
        onPlaced: ({ placement, arrow }) => {
          const content = this.rendersArrow && this.interactiveContent
            ? popup.querySelector<HTMLElement>('[part="body"]')
            : null;
          // A fractional line box can round to a one-pixel scroll range. Do not put that
          // accidental scroll surface ahead of the popup's actionable content in Tab order.
          content?.toggleAttribute(
            'data-overflowing',
            content.scrollHeight > content.clientHeight + 1 || content.scrollWidth > content.clientWidth + 1,
          );
          this.placementPending = false;
          this.positionedAnchor = anchor;
          this.anchorPositioned = true;
          const side = applyOverlayArrow(arrowElement, {
            placement,
            coords: arrow,
            enabled: this.rendersArrow,
            arrowPlacement: this.arrowPlacement,
            arrowPadding,
            rtl: this.effectiveDirection === 'rtl',
            sizeProperty: '--arrow-size',
            fallbackSizeProperty: '--lr-tooltip-arrow-size',
          });
          if (side !== this.resolvedSide) this.resolvedSide = side;
        },
      });
      this.cleanup = operation;
      void operation.ready.then(positioned => {
        if (!positioned && this.cleanup === operation && this.open) {
          this.restoreFocusOnClose = safelyComposedContains(this, deepActiveElementIn(this.ownerDocument));
          void this.forceClose();
        }
      });
    }
  }
  private triggerExpanded(): boolean {
    const trigger = this.triggerElement;
    if (!trigger) return false;
    return trigger.getAttribute('aria-expanded') === 'true' ||
      resolveOverlayAccessibleTrigger(trigger).getAttribute('aria-expanded') === 'true';
  }

  private syncTriggerA11y(): void {
    if ((this.open || this.delayTimer.pendingDirection === 'show') && this.triggerExpanded()) {
      if (this.open) void this.forceClose();
      else this.cancelPendingTransition();
    }
    const trigger = this.triggerElement ?? null;
    const proxy = this.descriptionProxy;
    const contribution = {
      labels: proxy && this.labelMode === 'label' ? [proxy] : [],
      descriptions: proxy && this.labelMode === 'description' && (this.open || this.focusDescribesTrigger) ? [proxy] : [],
    };
    if (this.triggerAria) this.triggerAria.update(trigger, contribution);
    else this.triggerAria = acquireAriaOwnership(trigger, contribution);

    const accessibleTrigger = this.accessibleTrigger;
    const observe = this.open || this.delayTimer.pendingDirection === 'show' || contribution.labels.length || contribution.descriptions.length;
    this.observeTriggerTarget(observe ? trigger : null, observe && trigger ? resolveOverlayAccessibleTrigger(trigger) : accessibleTrigger);
    const distinctAccessibleTrigger = accessibleTrigger !== trigger ? accessibleTrigger : null;
    if (this.accessibleTriggerAria) {
      this.accessibleTriggerAria.update(distinctAccessibleTrigger, contribution);
    } else {
      this.accessibleTriggerAria = acquireAriaOwnership(distinctAccessibleTrigger, contribution);
    }
    if (this.overlayHandle?.isActive() && !this.virtualAnchor) {
      this.overlayHandle.updateRestoreFocusTo(this.restoreFocusTarget());
    }
  }

  /** Track replacement focus controls only while a trigger relationship is active. */
  private observeTriggerTarget(trigger: HTMLElement | null, control: HTMLElement | null): void {
    this.triggerTargetObserver?.disconnect();
    if (!trigger || !this.isConnected) {
      this.triggerTargetUpgrades?.disconnect();
      return;
    }
    this.triggerTargetUpgrades ??= new CustomElementUpgradeObserver(() => this.syncTriggerA11y());
    this.triggerTargetUpgrades.observeElement(trigger);
    const Observer = this.ownerDocument.defaultView?.MutationObserver;
    if (!Observer) return;
    this.triggerTargetObserver ??= new Observer(() => this.syncTriggerA11y());
    const options: MutationObserverInit = {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-disabled', 'aria-expanded', 'aria-hidden', 'class', 'disabled', 'hidden', 'href', 'inert', 'name', 'role', 'slot', 'style', 'tabindex', 'type'],
    };
    this.triggerTargetObserver.observe(trigger, options);
    for (let node: Element | null = control; node; node = composedParentElement(node)) {
      if (node.shadowRoot) this.triggerTargetObserver.observe(node.shadowRoot, options);
      if (node === trigger) break;
    }
  }

  private get accessibleTrigger(): HTMLElement | null {
    if (!this.triggerElement) return null;
    return this.labelMode === 'label'
      ? resolveOverlayAccessibleTrigger(this.triggerElement)
      : resolveAccessibleTrigger(this.triggerElement);
  }

  private releaseTriggerA11y(): void {
    this.triggerTargetObserver?.disconnect();
    this.triggerTargetObserver = undefined;
    this.triggerTargetUpgrades?.disconnect();
    this.triggerTargetUpgrades = undefined;
    this.accessibleTriggerAria?.release();
    this.accessibleTriggerAria = undefined;
    this.triggerAria?.release();
    this.triggerAria = undefined;
  }
  /** Runs `show()`/`hide()` after the matching delay, replacing whatever was pending. */
  private requestTransition(next: boolean): void {
    this.cancelPendingTransition();
    if (this.disabled || (next && this.triggerExpanded())) return;
    const delay = this.interactionDelay(next);
    if (delay <= 0) {
      if (next) void this.show();
      else void this.hide();
      return;
    }
    const view = this.ownerDocument.defaultView;
    if (!view) return;
    this.delayTimer.schedule(view, delay, next ? 'show' : 'hide', () => {
      if (next) void this.show();
      else void this.hide();
    });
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
    trigger.addEventListener('click', this.onTriggerClick);
    trigger.addEventListener('pointerdown', this.onTriggerPointerDown);
    trigger.addEventListener('pointercancel', this.onTriggerPointerCancel);
    trigger.addEventListener('contextmenu', this.onTriggerPointerCancel);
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
    this.focusDescribesTrigger = false;
  }
  /** Whether `trigger` is currently held open by a real user interaction -- the pointer resting
   *  over it, or focus sitting inside it. `:hover` is the browser's own post-layout hover state,
   *  which is exactly the question being asked ("is the pointer over THIS node") and needs no
   *  pointer-coordinate bookkeeping of our own. Both are wrapped because a detached or
   *  not-yet-laid-out node can throw on `matches()` in some engines. */
  private isTriggerHeld(trigger: HTMLElement): boolean {
    if (isHovered(trigger)) return true;
    const active = deepActiveElementIn(trigger.ownerDocument);
    return safelyComposedContains(trigger, active);
  }

  private adoptTrigger(next: HTMLElement | undefined): void {
    if (next === this.triggerElement) {
      this.syncTriggerA11y();
      return;
    }
    const hadTrigger = this.triggerElement !== undefined;
    // Swapping the slotted trigger (a conditional template, a repeat() re-key)
    // must strip the outgoing element's listeners and stale aria-describedby
    // before adopting the new one -- otherwise the old node keeps driving this
    // tooltip's open state and keeps pointing assistive tech at it.
    this.cancelPendingTransition();
    if (this.triggerElement) {
      this.unbindTrigger(this.triggerElement);
    }
    this.triggerElement = next;
    if (!this.triggerElement) {
      this.syncTriggerA11y();
      if (hadTrigger && this.open && !this.resolveAnchor()) void this.forceClose();
      return;
    }
    this.bindTrigger(this.triggerElement);
    this.syncTriggerA11y();
    // A list that re-renders (a chat transcript, a log view, anything virtualized) replaces the
    // `for` target with a FRESH node rather than moving the old one. The outgoing element is
    // detached before it can fire the `mouseleave` that normally closes a resting tooltip, and the
    // incoming element is not necessarily under the pointer -- so a pointer-held tooltip used to
    // survive the swap and hang over a trigger nobody was pointing at. Reported live as several
    // resting tooltips visible simultaneously with the pointer over none of them. Re-derive the
    // open state from the NEW element instead of inheriting the outgoing one's: keep it open only
    // while the incoming trigger is genuinely hovered or focused.
    if (hadTrigger && this._open && this.openedByPointer && !this.isTriggerHeld(this.triggerElement)) {
      void this.forceClose();
    }
    // An initially-open tooltip reaches its first updated() before slotchange has supplied the
    // trigger, so that update has no anchor to position against. Re-run positioning once the
    // trigger exists, matching the initially-open popover path.
    if (this.open && !this.positionAfterUpdate) this.position();
    if (this.open && this.interactiveContent) this.activateTooltipOverlay();
  }
  private onTriggerSlotChange = (event: Event): void => {
    this.syncNamedTriggerMode();
    const slot = event.target as HTMLSlotElement;
    this.slottedTriggerElement = slot.assignedElements({ flatten: true })[0] as HTMLElement | undefined;
    this.syncInteractionTrigger();
  };
  private onEnter = (event: Event): void => {
    if (this.disabled) return;
    if (event.type === 'focusin') {
      // Any focus inside the trigger describes it; only keyboard focus opens it, and a
      // non-keyboard focus neither starts a show nor cancels a pending hide. Marked first, so the
      // one content pass below binds the observation that state needs.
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
    if (
      event.type === 'focusout' ? !this.opensOn('focus') : !this.opensOn('hover')
    ) return;
    const next = (event as FocusEvent | MouseEvent).relatedTarget;
    if (
      next !== null &&
      (next as Node).nodeType === 1 &&
      this.triggerElement &&
      composedContains(this.triggerElement, next as Element)
    ) {
      return;
    }
    if (event.type === 'focusout') {
      this.focusDescribesTrigger = false;
      if (this.contentSnapshot) this.bindContentObservation(this.contentSnapshot);
      this.syncTriggerA11y();
    }
    if (
      this.interactiveContent
        ? this.isPopupTarget(next) || this.retainsPopupInteraction(event)
        : event.type === 'mouseleave' && this.isPopupTarget(next)
    ) return;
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
    if (!this.opensOn('click')) return;
    this.syncTriggerA11y();
    // A tap that began on a closed tooltip opens it, even when the tap's own compatibility hover
    // already did: toggling here would close what that same tap just opened.
    if (touch && !touch.wasOpen) void this.show();
    else if (this._open) void this.hide();
    else void this.show();
  };
  private onPopupEnter = (event: Event): void => {
    if (this.isManual) return;
    // Only the interactions that open this tooltip may hold or revive it: a pointer crossing a
    // click-only tooltip while it fades out must not reopen it.
    if (event.type === 'mouseenter' ? !this.opensOn('hover') : !this._open && !this.opensOn('focus') && !this.opensOn('hover')) return;
    if (!this.interactiveContent) {
      // Hoverable content (WCAG 1.4.13): a pointer reaching the bubble of a hover tooltip keeps
      // it open by cancelling the hide that leaving the trigger scheduled.
      if (event.type === 'mouseenter' && this.opensOn('hover') && this._open && this.delayTimer.pendingDirection === 'hide') {
        this.cancelPendingTransition();
      }
      return;
    }
    this.cancelPendingTransition();
    void this.show();
  };
  private onPopupLeave = (event: Event): void => {
    if (this.isManual) return;
    if (!this.interactiveContent && (event.type !== 'mouseleave' || !this.opensOn('hover') || !this._open)) return;
    // A click-opened surface stays until a click or Escape closes it, wherever the pointer goes.
    if (event.type === 'mouseleave' ? !this.opensOn('hover') : !this.opensOn('focus') && !this.opensOn('hover')) return;
    if (this.interactiveContent && this.retainsPopupInteraction(event)) return;
    const next = (event as FocusEvent | MouseEvent).relatedTarget;
    if (
      next !== null
      && (
        (this.triggerElement && safelyComposedContains(this.triggerElement, next)) ||
        this.isPopupTarget(next)
      )
    ) return;
    this.requestTransition(false);
  };
  private retainsPopupInteraction(event: Event): boolean {
    if (event.type === 'mouseleave') return this.isPopupTarget(deepActiveElementIn(this.ownerDocument));
    return this.opensOn('hover') && (
      isHovered(this.triggerElement) ||
      this.renderRoot.querySelector('[part~="popup"]:hover') !== null
    );
  }
  private isPopupTarget(target: EventTarget | null): boolean {
    if (target === null || (target as Node).nodeType !== 1) return false;
    const element = target as Element;
    const slot = this.activeContentSlot;
    const popup = this.renderRoot.querySelector<HTMLElement>('[part~="popup"]');
    return (
      (popup !== null && safelyComposedContains(popup, element)) ||
      slot?.assignedElements({ flatten: true }).some((root) => safelyComposedContains(root, element)) === true
    );
  }

  private onContentSlotChange = (event: Event): void => {
    if ((event.target as Element | null)?.localName !== 'slot') return;
    // One inspection per slot change even while closed: assignment is a discrete event, unlike the
    // continuous content observation a closed description-mode tooltip skips.
    this.updateInteractiveContent();
  };

  private clearContentSlotListeners(): void {
    for (const slot of this.contentSlotListeners) {
      slot.removeEventListener('slotchange', this.onContentSlotChange);
    }
    this.contentSlotListeners.clear();
  }

  private syncContentSlotListeners(slots: ReadonlySet<HTMLSlotElement>): void {
    const activeSlot = this.activeContentSlot;
    for (const slot of this.contentSlotListeners) {
      if (slots.has(slot) && slot !== activeSlot) continue;
      slot.removeEventListener('slotchange', this.onContentSlotChange);
      this.contentSlotListeners.delete(slot);
    }
    for (const slot of slots) {
      if (slot === activeSlot || this.contentSlotListeners.has(slot)) continue;
      slot.addEventListener('slotchange', this.onContentSlotChange);
      this.contentSlotListeners.add(slot);
    }
  }

  private inspectContent(): TooltipContentSnapshot {
    const snapshot: TooltipContentSnapshot = {
      actionable: false,
      assigned: false,
      blank: false,
      awaitingShadowRoot: false,
      labelReferenceRoots: new Set<Document | ShadowRoot>(),
      labelReferenceIds: new Set<string>(),
      referencedElements: new Set<Element>(),
      text: '',
      externalRoots: new Set<Node>(),
      shadowRoots: new Set<ShadowRoot>(),
      forwardingSlots: new Set<HTMLSlotElement>(),
      composedAncestors: new Set<Element>(),
    };
    const activeSlot = this.activeContentSlot;
    if (!activeSlot) return snapshot;
    const renderRoot = this.renderRoot ?? this.shadowRoot;
    const assignedNodes = activeSlot.assignedNodes();
    snapshot.assigned = assignedNodes.some((node) => !isBlankText(node));
    snapshot.blank = assignedNodes.length > 0 && !snapshot.assigned;
    if (!snapshot.assigned) return snapshot;

    // The popup hides itself with `visibility: hidden` while closed. Visibility inherits through
    // slots, so reading consumer content in that state would otherwise classify every closed
    // tooltip as empty/non-actionable. Temporarily replace only that internal visibility with the
    // host's inherited value; consumer-authored hidden/visibility rules on the content or its
    // outer composed ancestors still participate in each getComputedStyle() call below.
    // The content slot is rendered inside the popup.
    const popup = activeSlot.closest<HTMLElement>('[part~="popup"]')!;
    const bypassClosedVisibility =
      popup.hasAttribute('data-hidden') || this.placementPending;
    const previousVisibility = popup.style.getPropertyValue('visibility');
    const previousVisibilityPriority = popup.style.getPropertyPriority('visibility');
    // A settled-closed (or never-opened) popup also carries `hidden` -> `display: none`, which
    // -- unlike `visibility` -- generates no boxes for its whole subtree at all, so the
    // `visibility` bypass above alone can no longer make slotted content measurable. Bypass it
    // too, under the same condition: `popupHidden` is only ever true in the same closed/
    // not-yet-positioned states `bypassClosedVisibility` already covers. WebKit's UA stylesheet
    // marks its own `[hidden] { display: none }` rule `!important`, which no inline override (even
    // `!important`, itself only ever an *author*-level declaration) can beat -- the `hidden`
    // property itself must come off.
    const previousHidden = popup.hidden;
    if (bypassClosedVisibility) {
      const hostVisibility = this.ownerDocument.defaultView?.getComputedStyle(this).visibility ?? 'visible';
      popup.style.setProperty('visibility', hostVisibility);
      popup.hidden = false;
    }
    try {
      const visitedContentElements = new Set<Element>();
      const elementStates = new Map<Element, Readonly<AccessibilityElementState>>();
      const accessibilityText = composedAccessibilityTextResult(activeSlot, {
        // Reuse the shared walk's node/depth budgets for actionability and observer enrollment too.
        // Side effects only record nodes the bounded traversal actually reached; returning false
        // preserves its normal accessible-text projection.
        shouldPruneNode: (node) => {
          if (node.getRootNode() !== renderRoot && !this.contains(node)) {
            snapshot.externalRoots.add(node);
          }
          if (node.nodeType !== 1) return false;
          const element = node as Element;
          visitedContentElements.add(element);
          if (element.localName === 'slot') snapshot.forwardingSlots.add(element as HTMLSlotElement);
          if (element.shadowRoot) snapshot.shadowRoots.add(element.shadowRoot);
          else if (element.localName.includes('-')) snapshot.awaitingShadowRoot = true;
          return false;
        },
        // Reuse the walk's per-inspection visibility reads for both content and ancestors.
        // A later inspection gets fresh state, including after the popup visibility is restored.
        onElementState: (element, state) => elementStates.set(element, state),
      });
      for (const element of elementStates.keys()) {
        if (!visitedContentElements.has(element) && element !== this) {
          snapshot.composedAncestors.add(element);
        }
      }
      for (const element of visitedContentElements) {
        const imageMapElement = element.localName === 'map' || element.localName === 'area';
        if (imageMapElement) {
          // Image-map visibility belongs to an image that can live outside the tooltip. Keep it
          // observed even while hidden, so revealing the image restores the projected label.
          const image = imageMapImageFor(element);
          if (image) {
            snapshot.externalRoots.add(image);
            // When the text walk exhausted its smaller shared lookup budget on `<map>` before
            // reaching its `<area>` children, include those areas for actionability so interactive
            // image-map links are not downgraded to a non-interactive tooltip.
            if (element.localName === 'map' && accessibilityText.truncated && !isAccessibilitySubtreeExcluded(element)) {
              for (const area of element.querySelectorAll('area')) {
                visitedContentElements.add(area);
              }
            }
          }
        }
        if (!isActionableElement(element)) continue;
        // Image maps historically resolve actionability independently of the text walk's shared
        // lookup budget. Keep that verdict when the text projection exhausts its smaller budget.
        const state = imageMapElement ? undefined : elementStates.get(element);
        // Text-omitted nodes can still be authored focus stops, such as a displayed stylesheet.
        // Preserve their actionability even though the text walk never needed their visibility.
        const excluded = state?.subtreeExcluded ?? isAccessibilitySubtreeExcluded(element);
        if (excluded) continue;
        const visibilityHidden = state?.visibilityHidden ?? isAccessibilityVisibilityHidden(element);
        if (!visibilityHidden) snapshot.actionable = true;
      }
      snapshot.text = accessibilityText.text.replace(/\s+/g, ' ').trim();
      for (const root of accessibilityText.labelReferenceRoots) {
        snapshot.labelReferenceRoots.add(root);
      }
      for (const id of accessibilityText.labelReferenceIds) snapshot.labelReferenceIds.add(id);
      for (const reference of accessibilityText.referencedElements) {
        snapshot.referencedElements.add(reference);
        snapshot.externalRoots.add(reference);
      }
    } finally {
      if (bypassClosedVisibility) {
        if (previousVisibility) {
          popup.style.setProperty('visibility', previousVisibility, previousVisibilityPriority);
        } else {
          popup.style.removeProperty('visibility');
        }
        popup.hidden = previousHidden;
      }
    }
    return snapshot;
  }

  private observeContentNode(observer: MutationObserver, node: Node): void {
    if (node.nodeType === 3) {
      observer.observe(node, { characterData: true });
      return;
    }
    if (node.nodeType !== 1 && node.nodeType !== 11) return;
    observer.observe(node, {
      attributes: true,
      attributeFilter: [
        'aria-hidden',
        'aria-label',
        'aria-labelledby',
        'alt',
        'class',
        'contenteditable',
        'hidden',
        'href',
        'inert',
        'name',
        'open',
        'role',
        'slot',
        'style',
        'tabindex',
        'usemap',
      ],
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  /** True while something reads the content-derived name, description or role: the open popup, a
   *  focused trigger, or `label` mode, where the content is the trigger's accessible name. */
  private get contentNeeded(): boolean {
    return this.open || this.labelMode === 'label' || (this.focusDescribesTrigger && this.labelMode === 'description');
  }

  /** The cheap closed-state observation: direct structure only, no content inspection. */
  private observeStructureOnly(): void {
    this.stopLabelReferenceIdentityObservation?.();
    this.stopLabelReferenceIdentityObservation = undefined;
    this.cancelShadowContentScan();
    const observer = this.contentObserver;
    if (!observer) return;
    observer.disconnect();
    observer.observe(this, { childList: true, attributes: true, attributeFilter: ['slot'], subtree: true });
  }

  private bindContentObservation(snapshot: TooltipContentSnapshot): void {
    if (!this.contentNeeded) {
      this.observeStructureOnly();
      return;
    }
    this.stopLabelReferenceIdentityObservation?.();
    this.stopLabelReferenceIdentityObservation = undefined;
    if (this.isConnected && snapshot.labelReferenceRoots.size > 0) {
      const Observer = this.ownerDocument.defaultView?.MutationObserver;
      // Only a record touching a referenced id or element can change the name; anything else in
      // the root is ignored without rerunning the content inspection.
      const cleanups = [...snapshot.labelReferenceRoots].map((root) =>
        subscribeInheritedAttributes(root, Observer, {
          attributes: ['id'],
          childList: true,
          changed: (records) => {
            if (labelReferenceRecordsMatter(records, snapshot.labelReferenceIds, snapshot.referencedElements)) {
              this.updateInteractiveContent();
            }
          },
        }));
      this.stopLabelReferenceIdentityObservation = () => {
        for (const cleanup of cleanups) cleanup?.();
      };
    }
    if (!this.contentObserver) return;
    // `disconnect()` silently drops any record it already queued but has not yet delivered --
    // normally harmless (the observed node's up-to-date state is what the *next* mutation would
    // report anyway), but inspectContent()'s own settled-closed `hidden` bypass just above writes
    // to the popup around every call, which can shift exactly when the browser queues/delivers an
    // unrelated ancestor mutation closely enough that a genuine consumer mutation (e.g. reverting
    // an ancestor's `display: none`) queues and then gets discarded right here before its callback
    // ever runs -- reproducible on WebKit. Draining first and scheduling one more pass for any
    // record that was about to be lost keeps that mutation from going unobserved.
    const pendingRecords = this.contentObserver.takeRecords();
    const pendingMatter = pendingRecords.length > 0 && accessibleTextRecordsMatter(this.contentObserver, pendingRecords);
    const observer = this.contentObserver;
    if (!snapshot.assigned && !snapshot.blank) {
      observer.disconnect();
      observer.observe(this, { childList: true, attributes: true, attributeFilter: ['slot'], subtree: true });
      return;
    }
    bindAccessibleTextObserver(observer, this);
    if (pendingMatter) queueMicrotask(() => {
      if (this.isConnected && this.contentObserver === observer) this.updateInteractiveContent();
    });
    this.observeContentNode(observer, this);
    for (const root of snapshot.externalRoots) this.observeContentNode(observer, root);
    for (const root of snapshot.shadowRoots) this.observeContentNode(observer, root);
  }

  private updateInteractiveContent(fromShadowContentScan = false): void {
    if (!fromShadowContentScan) this.shadowContentScanAttempts = 0;
    const snapshot = this.inspectContent();
    this.contentSnapshot = snapshot;
    this.interactiveContent = snapshot.actionable;
    this.blankContentAssignment = snapshot.blank;
    this.syncContentSlotListeners(snapshot.forwardingSlots);
    this.bindContentObservation(snapshot);
    this.scheduleShadowContentScan(snapshot.awaitingShadowRoot);
    this.updateDescriptionProxy();
  }
  private scheduleShadowContentScan(awaitingShadowRoot: boolean): void {
    this.cancelShadowContentScan(false);
    if (
      !awaitingShadowRoot
      || !this.open
      || !this.isConnected
      || this.shadowContentScanAttempts >= MAX_SHADOW_CONTENT_SCAN_FRAMES
    ) return;
    const view = this.ownerDocument.defaultView;
    if (!view) return;
    this.shadowContentScanView = view;
    this.shadowContentScanFrame = view.requestAnimationFrame(() => {
      this.shadowContentScanFrame = undefined;
      this.shadowContentScanView = undefined;
      this.shadowContentScanAttempts++;
      this.updateInteractiveContent(true);
    });
  }
  private cancelShadowContentScan(resetAttempts = true): void {
    if (this.shadowContentScanFrame !== undefined) {
      this.shadowContentScanView?.cancelAnimationFrame(this.shadowContentScanFrame);
    }
    this.shadowContentScanFrame = undefined;
    this.shadowContentScanView = undefined;
    if (resetAttempts) this.shadowContentScanAttempts = 0;
  }
  private ensureDescriptionProxy(): void {
    if (!this.descriptionProxy) {
      this.descriptionProxy = this.ownerDocument.createElement('span');
      this.descriptionProxy.id = this.descriptionId;
      this.descriptionProxy.slot = '__lr-tooltip-description';
      this.descriptionProxy.hidden = true;
      this.descriptionProxy.dataset['lyraTooltipDescription'] = '';
    }
    this.updateDescriptionProxy();
  }
  private updateDescriptionProxy(): void {
    if (!this.descriptionProxy) return;
    if (this.descriptionProxy.parentNode !== this) this.append(this.descriptionProxy);
    const hostLabel = this.getAttribute('aria-label');
    const visibleContent = this.contentSnapshot?.text ?? '';
    const hasAssignment = this.contentSnapshot?.assigned ?? false;
    const description = hostLabel !== null
      ? hostLabel.trim()
      : (this.accessibleLabel || visibleContent || (hasAssignment ? '' : this.content ?? '')).trim();
    if (this.descriptionProxy.textContent !== description) this.descriptionProxy.textContent = description;
  }
  override render(): TemplateResult {
    const hostLabel = this.getAttribute('aria-label');
    const propertyLabel = this.accessibleLabel ?? '';
    const hasExplicitLabel = hostLabel !== null || propertyLabel.length > 0;
    const label = hostLabel !== null ? hostLabel : propertyLabel;
    const popupLabel = this.interactiveContent
      ? hasExplicitLabel ? label : this.localize('popover')
      : hasExplicitLabel ? label : nothing;
    return html`
      <span part="trigger">
        ${this.namedTriggerMode
          ? html`<slot name="trigger" @slotchange=${this.onTriggerSlotChange}></slot>`
          : html`<slot @slotchange=${this.onTriggerSlotChange}></slot>`}
      </span>
      <slot name="__lr-tooltip-description" hidden></slot>
      <div id=${this.tooltipId} part="popup base tooltip base__popup tooltip__popup" role=${this.interactiveContent ? 'dialog' : 'tooltip'}
        aria-label=${popupLabel}
        ?hidden=${this.popupHidden}
        ?data-hidden=${!this.open || !this.anchorPositioned}
        ?data-has-arrow=${this.rendersArrow}
        @mouseenter=${this.onPopupEnter} @mouseleave=${this.onPopupLeave}
        @focusin=${this.onPopupEnter} @focusout=${this.onPopupLeave}>
        <span part="body" tabindex=${this.rendersArrow && !this.interactiveContent ? '-1' : nothing}>
          ${this.namedTriggerMode
            ? html`<slot @slotchange=${this.onContentSlotChange}>${this.content}</slot>`
            : html`<slot name="content" @slotchange=${this.onContentSlotChange}>${this.content}</slot>`}${this.blankContentAssignment ? this.content : nothing}
        </span>
        ${this.rendersArrow
          ? html`<span part="arrow base__arrow tooltip__arrow arrow-${this.resolvedSide}"></span>`
          : nothing}
      </div>
    `;
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-tooltip': LyraTooltip; } }
