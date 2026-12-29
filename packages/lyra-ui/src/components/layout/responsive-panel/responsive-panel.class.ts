import { requestThenCommit } from '../../../internal/request-commit.js';
import { ModalOpenRequest } from '../../../internal/modal-open-request.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { AllocationObserverController, OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { isAccessibilitySubtreeExcluded } from '../../../internal/accessibility-exposure.js';
import { NativeModalCarrier } from '../../../internal/native-modal-carrier.js';
import { ModalSurfaceController } from '../../../internal/modal-surface-controller.js';
import { nativeModalCarrierStyles } from '../../../internal/native-modal-carrier.styles.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import type { Placement } from '@floating-ui/dom';
import { resolveCssLength } from '../../../internal/css-length.js';
import { RelativeBreakpointUnitObserver } from '../../../internal/relative-breakpoint-unit-observer.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { composedAccessibilityTextResult } from '../../../internal/accessibility-visibility.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import {
  blankNumberConverter,
  declaredDefaultConverter,
  literalSetConverter,
  omittedEmptyStringConverter,
  optionalLiteralSetConverter,
} from '../../../internal/converters.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-warning.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import {
  activateOverlay,
  type OverlayActivationOptions,
  type OverlayHandle,
} from '../../../internal/overlay-manager.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  cancelDeferredFocusReturn,
  captureFocusReturnOpener,
  closedOverlayTargetsFor,
  scheduleDeferredFocusReturn,
  targetNearRemoved,
} from '../../../internal/deferred-focus-return.js';
import { focusFirstAvailable, isComposedFocusAvailable } from '../../../internal/focus-navigation.js';
import { ResponsivePanelPopover } from './responsive-panel-popover.js';
import { styles } from './responsive-panel.styles.js';
import { resolveResponsivePanelEffectiveMode } from './responsive-panel-mode.js';
import type { LyraResponsivePanelMode, LyraResponsivePanelEffectiveMode } from './responsive-panel-mode.js';
import { attributeOf, childNodesOf, localNameOf, matchesOf, querySelectorAllOf } from '../../../internal/safe-dom-read.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_responsivePanel } from '../../../internal/default-strings/layout.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export { resolveResponsivePanelEffectiveMode } from './responsive-panel-mode.js';
const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6, [role="heading"]';

const isSlot = (node: Node): node is HTMLSlotElement => localNameOf(node as Element) === 'slot';

/** The nodes that `node` shows: a wrapper's forwarding slot shows what is assigned to it. */
function shownNodes(node: Node): readonly Node[] {
  const assigned = isSlot(node) ? node.assignedNodes() : [];
  return assigned.length > 0 ? assigned : [...childNodesOf(node)];
}

/** The first heading that neither it nor a node around it, up to `nodes`, hides. */
function exposedHeading(nodes: readonly Node[]): Element | undefined {
  for (const node of nodes) {
    if (!isElementNode(node)) continue;
    const heading = matchesOf(node, HEADING_SELECTOR) ? node : exposedHeading(shownNodes(node));
    if (heading && !isAccessibilitySubtreeExcluded(node)) return heading;
  }
  return undefined;
}

/** `nodes` and what every forwarding slot in them forwards, which is outside their subtrees. */
function withForwardedNodes(nodes: readonly Node[]): Node[] {
  return nodes.flatMap((node) => {
    if (!isElementNode(node)) return [node];
    const slots = [node, ...querySelectorAllOf(node, 'slot')!].filter(isSlot);
    return [node, ...slots.flatMap((slot) => withForwardedNodes(slot.assignedNodes()))];
  });
}
const DEFAULT_OVERLAY_BREAKPOINT = '768px';
/** `DEFAULT_OVERLAY_BREAKPOINT` in CSS pixels, for an `overlayBreakpoint` that does not resolve. */
const DEFAULT_OVERLAY_BREAKPOINT_PX = 768;

export type { LyraResponsivePanelMode, LyraResponsivePanelEffectiveMode } from './responsive-panel-mode.js';

const RESPONSIVE_PANEL_MODE = literalSetConverter<LyraResponsivePanelMode>(
  ['inline', 'overlay', 'auto'],
  'auto'
);

/** The modal shapes, which can also replace a popover on a narrow viewport. */
export type LyraResponsivePanelNarrowShape = 'fullscreen' | 'bottom-sheet' | 'start' | 'end';
export type LyraResponsivePanelShape = LyraResponsivePanelNarrowShape | 'popover';

const RESPONSIVE_PANEL_SHAPE = literalSetConverter<LyraResponsivePanelShape>(
  ['fullscreen', 'bottom-sheet', 'start', 'end', 'popover'],
  'fullscreen'
);
const RESPONSIVE_PANEL_NARROW_SHAPE = optionalLiteralSetConverter<LyraResponsivePanelNarrowShape>(
  ['fullscreen', 'bottom-sheet', 'start', 'end'],
);
/** The width at which `lr-dialog fullscreen-narrow` switches too. */
const DEFAULT_NARROW_BREAKPOINT = '40rem';
const DEFAULT_DISTANCE = 8;

/** Reason the panel was closed, forwarded as `lr-close` detail.reason --
 *  mirrors lr-dialog's own `DialogCloseReason` shape. `'escape'` and
 *  `'backdrop'` are emitted by the overlay presentation's own built-in
 *  dismiss triggers (they can't occur while inline, since there's no
 *  backdrop/document-keydown trap wired up then); a press outside a popover
 *  is `'backdrop'` too. Any other string is
 *  whatever a caller passes to `close()`. */
export type LyraResponsivePanelCloseReason =
  | 'escape'
  | 'backdrop'
  | 'api'
  | (string & Record<never, never>);

export interface LyraResponsivePanelModeChangeDetail {
  mode: LyraResponsivePanelEffectiveMode;
}

/** The accepted dismissal reason. */
export interface LyraResponsivePanelCloseDetail {
  reason: LyraResponsivePanelCloseReason;
}

export interface LyraResponsivePanelEventMap {
  'lr-close-request': CustomEvent<LyraResponsivePanelCloseDetail>;
  'lr-close': CustomEvent<LyraResponsivePanelCloseDetail>;
  'lr-mode-change': CustomEvent<LyraResponsivePanelModeChangeDetail>;
}

/**
 * `<lr-responsive-panel>` — the same slotted content either docked inline
 * in the page's normal layout flow (desktop) or presented as a full-screen/
 * bottom-sheet overlay, depending on its allocated inline size. Typical uses:
 * a settings panel or a conversation-history sidebar that's a permanent
 * docked pane on a wide screen but a modal on a phone.
 *
 * Breakpoint detection observes this component and compares its allocation with
 * `overlayBreakpoint`. Resizing a containing layout across the breakpoint while
 * `mode="auto"` (the default) updates the
 * effective presentation without unmounting or re-creating the slotted
 * content: inline and overlay presentation share the exact same shadow DOM
 * structure (only a css class, top-layer presentation, overlay-only `role`/`aria-modal`
 * attributes, and backdrop element differ), so lit-html's diffing keeps
 * `[part="body"]` and its `<slot>` as the same DOM node across the
 * transition -- scroll position and focus inside the slotted content survive
 * it for free. When an open inline panel becomes modal, focus already inside
 * is preserved and outside focus moves to the first available target. Closing
 * still returns to the opener captured by the original inline open.
 *
 * Closing the overlay presentation returns focus to that opener as the panel closes and, when that
 * attempt could not land (a host commonly hides its own opener while the panel is open and
 * re-shows it from its own render in response to `lr-close` or its own `open = false` write), again
 * once the close's update has completed and one animation frame has passed. That second pass only
 * acts while focus is still inside the closed panel or has fallen to `<body>` -- focus moved
 * elsewhere in the meantime is never taken back -- and when the opener still cannot take focus,
 * focus is left where it is. A reopen, or a disconnect, abandons it.
 *
 * The overlay presentation uses the library's shared overlay coordinator for
 * focus trapping, Escape/backdrop dismissal, inerting, and stack ordering,
 * while retaining this component's own responsive rendering and close event.
 * Its surface enters the browser top layer, so sticky headers and ancestor
 * stacking contexts cannot cover it. The host stays in its authored slot.
 *
 * `shape="popover"` presents the overlay beside the element that `for` or `anchor` names instead:
 * non-modal, without backdrop, focus trap or scroll lock. Escape and a press outside close it, and
 * focus returns to that control. The panel does not open itself on a click; the application writes
 * `open`, as with every other shape. `narrow-shape` replaces the popover with a modal shape while the
 * viewport is narrow. Slotted content stays mounted through every change of presentation.
 *
 * Accessible name (overlay presentation only -- the inline presentation has
 * no dialog semantics to name), in priority order: if the host element itself
 * has an `aria-label` attribute set, its value wins outright, overriding
 * every source below -- the standard ARIA convention for a consumer that
 * wants full control over the announced name, matching lr-dialog's
 * `accessibleLabel` pattern. Otherwise a non-blank `label` is used.
 * When both are empty, this falls back to the `header` slot's content -- a
 * heading element (`h1`–`h6` or `[role="heading"]`) among the slotted header
 * content wins if present (a slotted header element itself, else the first
 * heading inside one), otherwise the header slot's full text content is
 * used, mirroring lr-dialog's `headingText` fallback (this uses `aria-label`, a copied string,
 * rather than `aria-labelledby`: the header content is light DOM while
 * `[part="panel"]` lives in this element's shadow tree, and an ID-reference
 * attribute can't resolve across that boundary). A panel opened without a
 * host `aria-label`, `label`, or header content receives the localized
 * `responsivePanel` fallback, so every overlay dialog remains named.
 *
 * @customElement lr-responsive-panel
 * @slot - The panel body.
 * @slot header - Optional header content, rendered above the body.
 * @slot footer - Optional footer content (e.g. action buttons), rendered below the body.
 * @event lr-close-request - Cancelable proposal before dismissal; detail is `{ reason }`.
 *   Fires for `close()` in both presentations and for the overlay dismiss triggers. Preventing default
 *   keeps the panel open. A plain `open = false` assignment remains a state write.
 * @event lr-close - Non-cancelable notification after closing; detail is `{ reason }`.
 *   Descendant notifications bubble too; check `event.target === event.currentTarget` when
 *   handling only this panel's dismissal.
 * @event lr-mode-change - `detail: LyraResponsivePanelModeChangeDetail`. Fired whenever the
 *   *effective* mode (not the `mode` prop's literal value, which may be `'auto'`) changes between
 *   `'inline'` and `'overlay'` -- crossing the breakpoint while `mode="auto"`, or the host
 *   reassigning `mode` to a value that changes the effective presentation. Never fired for the
 *   initial render, only for a live change thereafter.
 * @csspart base - The root wrapper; `display: none` while closed, positioned `fixed` while open
 *   and in the overlay presentation.
 * @csspart backdrop - The full-viewport scrim behind the panel -- only rendered in the modal overlay
 *   presentations, not for a popover.
 * @csspart panel - The panel surface itself (`role="dialog"` while open and in the overlay
 *   presentation).
 * @csspart header - The wrapper around the `header` slot.
 * @csspart body - The wrapper around the default slot.
 * @csspart footer - The wrapper around the `footer` slot.
 * Overlay state properties are resolved as inline fallbacks, so setting one on a panel or any
 * ancestor themes the overlay without changing docked panel chrome or shared tokens.
 * @cssprop --lr-responsive-panel-padding - Header, body and footer padding, each defaulting to its regional spacing.
 * @cssprop [--lr-responsive-panel-docked-radius=var(--lr-radius-container)] - Docked corner radius.
 * @cssprop [--lr-responsive-panel-docked-border-color=var(--lr-color-border-subtle)] - Docked border color.
 * @cssprop [--lr-responsive-panel-gap=var(--lr-space-s)] - Footer action gap.
 * @cssprop [--lr-responsive-panel-bg=var(--lr-color-surface)] - Background of `[part="panel"]` in the
 *   docked presentation; overlay presentations use `--lr-responsive-panel-overlay-panel-bg`.
 * @cssprop [--lr-responsive-panel-overlay-color=var(--lr-color-overlay)] - The overlay
 *   presentation's scrim color, applied to `[part="backdrop"]`.
 * @cssprop [--lr-responsive-panel-overlay-panel-bg=var(--lr-overlay-surface, var(--lr-color-surface-container-highest))] - Background
 *   of `[part="panel"]` in the overlay presentation.
 * @cssprop [--lr-responsive-panel-overlay-panel-shadow=var(--lr-overlay-shadow-modal, var(--lr-shadow-l))] - Shadow of
 *   `[part="panel"]` in the overlay presentation.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-highest)] - Shared modal surface
 *   fill behind the overlay panel hook, so one declaration retints it with lr-dialog.
 * @cssprop [--lr-overlay-shadow-modal=var(--lr-shadow-l)] - Shared modal elevation behind the overlay panel hook.
 * @cssprop [--lr-responsive-panel-sheet-max-block-size=85dvh] - Maximum height of the
 *   `shape="bottom-sheet"` overlay panel (falls back to `85vh` where `dvh` is unsupported).
 * @cssprop [--lr-responsive-panel-side-inline-size=var(--lr-size-20rem)] - Width of the
 *   `shape="start"`/`shape="end"` overlay panel along the inline axis.
 * @cssprop [--lr-responsive-panel-popover-inline-size=var(--lr-size-20rem)] - Width of the
 *   `shape="popover"` panel, capped by the space beside its anchor.
 * @cssprop [--lr-responsive-panel-docked-block-size=auto] - Block size of the docked `base`. Set
 *   `100%` to fill a host whose block size is set instead of shrinking to the content.
 * @cssprop [--lr-responsive-panel-body-overflow=auto] - Overflow of `body`. Set `hidden` (with the
 *   docked block size above when docked) to let a slotted child with `block-size: 100%` own
 *   scrolling; `body` already shrinks below its content.
 * @status stable
 * @since 4.0.0
 */
export class LyraResponsivePanel extends LyraElement<LyraResponsivePanelEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    responsivePanel: LYRA_DEFAULT_responsivePanel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private readonly openGuard = new VetoWriteGuard();
  private _open = false;
  private readonly closeRequest = new ModalOpenRequest();

  static override styles = [LyraElement.styles, nativeModalCarrierStyles, styles];

  /** Whether the panel is open. In the inline presentation this just means visible/mounted; in
   *  the overlay presentation this is the actual modal open/closed state.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(value: boolean) {
    markVetoGuardWrite(this.openGuard);
    this._open = Boolean(value);
    this.closeRequest.coalesce(this._open);
  }

  /** `'auto'` (default) tracks `overlay-breakpoint` against this element's allocation;
   * `'inline'`/`'overlay'` force that presentation. */
  @property({ reflect: true, converter: RESPONSIVE_PANEL_MODE })
  mode: LyraResponsivePanelMode = 'auto';

  /** Only affects the overlay presentation's visual treatment -- `'fullscreen'` (default) covers
   *  the whole viewport; `'bottom-sheet'` anchors to the block-end edge and doesn't cover the full
   *  height; `'start'`/`'end'` anchor to the matching *logical* inline edge instead, like a docked
   *  sidebar's slide-in-from-the-edge overlay counterpart -- the anchored edge, the panel's rounded
   *  free edge, and the geometry all flip automatically under `dir="rtl"` (logical
   *  `inset-inline-*`/border-radius properties, no `:dir()` selector involved). No entrance motion
   *  is implied by any shape value. This is a presentation-shape axis, not the library's shared
   *  semantic-tone `variant` vocabulary (`lr-button`/`lr-badge`/etc.) -- it deliberately uses a
   *  different property name to avoid colliding with that meaning. `'popover'` is the one non-modal
   *  shape: it anchors the panel to `for`/`anchor` (see the class doc). An unsupported value, or
   *  removing the attribute, normalizes to `'fullscreen'`.
   *  @default 'fullscreen' */
  @property({ reflect: true, converter: RESPONSIVE_PANEL_SHAPE })
  shape: LyraResponsivePanelShape = 'fullscreen';

  /** Id of the control in this panel's own root that `shape="popover"` is anchored to. The control
   *  also receives `aria-expanded`, `aria-controls` and the returned focus. */
  @property({ reflect: true, converter: omittedEmptyStringConverter }) for = '';

  /** Element that `shape="popover"` is positioned against, ahead of `for`. It receives no ARIA. */
  @property({ attribute: false }) anchor: Element | null = null;

  /** Preferred side and alignment of `shape="popover"`; flips when space is short and mirrors under RTL. */
  @property({ converter: declaredDefaultConverter('top') }) placement: Placement = 'top';

  /** Distance in pixels between `shape="popover"` and its anchor. */
  @property({ converter: blankNumberConverter(DEFAULT_DISTANCE) }) distance = DEFAULT_DISTANCE;

  /** Modal shape that replaces `shape="popover"` while the viewport is at most `narrow-breakpoint`
   *  wide. Unset, the panel stays a popover at every width. */
  @property({ attribute: 'narrow-shape', reflect: true, converter: RESPONSIVE_PANEL_NARROW_SHAPE })
  narrowShape: LyraResponsivePanelNarrowShape | undefined;

  /** Viewport width for `narrow-shape`, as a media query length. */
  @property({ attribute: 'narrow-breakpoint', converter: declaredDefaultConverter(DEFAULT_NARROW_BREAKPOINT) })
  narrowBreakpoint = DEFAULT_NARROW_BREAKPOINT;

  /** Accessible name for the overlay presentation's `role="dialog"`. Unused in the inline
   *  presentation, which has no dialog semantics to name. When empty, falls back to the `header`
   *  slot's content -- see the class doc for the full fallback order. Removing the attribute
   *  restores the empty default. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** CSS length compared with this element's allocated inline size in `mode="auto"`.
   * At or below the breakpoint, the effective presentation is `'overlay'`. Removing the attribute
   * restores `'768px'`. A zero-size allocation (an undisplayed host) is not a measurement and
   * keeps the current presentation. */
  @property({ attribute: 'overlay-breakpoint', converter: declaredDefaultConverter(DEFAULT_OVERLAY_BREAKPOINT) })
  overlayBreakpoint = DEFAULT_OVERLAY_BREAKPOINT;

  /** Host-level `aria-label` override for the overlay presentation's accessible name -- wins over
   *  every other source (`label`, the header-slot fallback), matching `<lr-dialog>`'s
   *  `accessibleLabel` pattern. See the class doc for the full precedence order. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  @state() private belowBreakpoint = false;
  @state() private resolvedMode: LyraResponsivePanelEffectiveMode = 'inline';
  @state() private narrow = false;
  /** Assumed until a browser has looked for the anchor. */
  @state() private anchored = true;
  private releaseNarrowQuery?: () => void;
  private readonly slotPresence = new SlotPresenceController(this);
  /** Fallback accessible name sourced from the `header` slot's content. */
  @state() private headingText?: string;

  private readonly allocation = new AllocationObserverController(this, {
    onInlineSize: (size) => this.onAllocation(size),
  });
  private readonly breakpointUnits = new RelativeBreakpointUnitObserver(
    this,
    () => this.onBreakpointUnitChange(),
    { renderRoot: () => this.renderRoot },
  );
  private readonly allocationFrame = new OwnedFrame(this);
  private allocationInlineSize?: number;
  private connectionSerial = 0;
  private lastTrigger?: HTMLElement;
  private overlayHandle?: OverlayHandle;
  private readonly nativeModal = new NativeModalCarrier(this, {
    onCancel: () => { if (this.overlayHandle?.isTopmost()) this.close('escape'); },
    onUnexpectedClose: () => {
      if (this.overlayHandle?.isTopmost()) this.close('escape');
      if (this.open) this.modalSurface.show();
    },
  });
  private readonly modalSurface = new ModalSurfaceController(
    this,
    this.nativeModal,
    () => this.shadowRoot?.querySelector<HTMLElement>('[part="base"]') ?? null,
  );
  private readonly popoverSurface = new ResponsivePanelPopover(this, {
    panel: () => this.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null,
    focusReturn: () => this.focusReturn(),
    unplaceable: () => this.close(),
  });
  private readonly headerObserver = new OwnedMutationObserver(this, () => {
    this.syncHeaderSlot(this.headerChildren());
  });
  /** Space-separated ids that describe the panel; forwarded to the modal panel only while it is open as an overlay. */
  @property({ attribute: 'aria-describedby' }) private hostDescribedBy: string | null = null;
  /** Keeps the host description on the one element that owns the open overlay's dialog role (the
   *  native carrier when one is presented, else the panel), following late and changed ids.
   *  Installed only while the host names targets. */
  private hostDescription?: HostDescriptionController;

  private readonly descriptionTarget = (): HTMLElement | null => {
    if (!this.open || this.effectiveMode !== 'overlay') return null;
    return this.renderRoot?.querySelector<HTMLElement>(
      this.nativeModal.requested ? '[data-native-modal-carrier]' : '[part="panel"]'
    ) ?? null;
  };

  private syncHostDescription(): void {
    if (this.hostDescribedBy === null) {
      if (!this.hostDescription) return;
      this.hostDescription.hostDisconnected();
      this.removeController(this.hostDescription);
      this.hostDescription = undefined;
      return;
    }
    this.hostDescription ??= new HostDescriptionController(this, this.descriptionTarget);
  }
  private ownerRealmGeneration = 0;
  /** Which overlay mechanics are engaged: the modal ones (scroll lock and shared modal registration),
   *  those of the popover, or none while closed or docked. Tracked apart from the properties it
   *  follows, so willUpdate can compare before and after regardless of which one changed. */
  private engaged?: 'modal' | 'popover' | undefined;
  private focusOverlayAfterUpdate = false;
  private isFirstUpdate = true;

  /** The currently resolved presentation. Composition/measurement is the sole write authority. */
  get effectiveMode(): LyraResponsivePanelEffectiveMode {
    return this.resolvedMode;
  }

  /** The shape on screen in the overlay presentation. */
  private get shownShape(): LyraResponsivePanelShape {
    if (this.shape !== 'popover') return this.shape;
    if (this.narrowShape && this.narrow) return this.narrowShape;
    return this.anchored ? 'popover' : 'fullscreen';
  }

  private syncNarrowQuery(): void {
    this.releaseNarrowQuery?.();
    this.releaseNarrowQuery = undefined;
    this.narrow = false;
    const view = this.ownerDocument.defaultView;
    if (this.shape !== 'popover' || !this.narrowShape || !this.isConnected || !view?.matchMedia) return;
    const query = view.matchMedia(`(max-width: ${this.narrowBreakpoint.trim() || DEFAULT_NARROW_BREAKPOINT})`);
    const apply = (): void => { this.narrow = query.matches; };
    query.addEventListener('change', apply);
    this.releaseNarrowQuery = () => query.removeEventListener('change', apply);
    apply();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.isFirstUpdate = !this.hasUpdated;
    // Light-DOM header content is invisible to a server render, so a hydrating first render keeps
    // the server's name and reads the header right after it.
    if (this.isFirstUpdate) {
      this.seedFirstRenderState(() => {
        // Measure once, after Lit restores any mode or breakpoint set before registration.
        this.measureAllocation();
        this.headingText = this.headerText(this.headerChildren()).text.trim() || undefined;
        this.syncNarrowQuery();
        this.anchored = this.shape !== 'popover' || this.popoverSurface.anchor !== null;
      });
    } else {
      if (['shape', 'narrowShape', 'narrowBreakpoint'].some((name) => changed.has(name))) this.syncNarrowQuery();
      this.anchored = this.shape !== 'popover' || this.popoverSurface.anchor !== null;
    }
    if (
      !this.isFirstUpdate &&
      (changed.has('overlayBreakpoint') || changed.has('mode')) &&
      this.isConnected
    ) {
      this.measureAllocation();
    }
    if (
      this.isFirstUpdate ||
      changed.has('mode') ||
      changed.has('belowBreakpoint')
    ) {
      this.resolvedMode = resolveResponsivePanelEffectiveMode(
        this.mode,
        this.belowBreakpoint
      );
    }

    // Captured on a genuine open transition only, independent of
    // effectiveMode at that moment -- so it reflects whatever triggered the
    // open even if a later breakpoint crossing (while still open) switches
    // the presentation to overlay before close() runs. Deliberately not
    // folded into the overlayOpen-engage branch below: that branch also
    // fires when only effectiveMode (not open) changes, which would
    // re-capture whatever currently has focus (e.g. something inside the
    // panel) instead of the original external trigger.
    if (changed.has('open') && this.open) {
      cancelDeferredFocusReturn(this);
      // Reopened by a listener of its own close, the panel holds the focus and keeps its opener.
      this.lastTrigger = captureFocusReturnOpener(this) ?? this.lastTrigger;
    }

    const wasEngaged = this.engaged;
    const engaged = this.resolvedMode !== 'overlay' || !this.open ? undefined
      : this.shownShape === 'popover' ? 'popover' : 'modal';
    if (engaged !== wasEngaged) {
      this.engaged = engaged;
      if (wasEngaged === 'popover') {
        const active = activeFocusFromHost(this);
        // Focus that the user moved elsewhere on the page stays there.
        this.popoverSurface.hide(!this.open && (!active || active === this.ownerDocument.body || composedContains(this, active)));
      }
      if (engaged === 'modal') {
        this.activateOverlayChrome();
        // Once the presentation becomes modal, focus cannot remain behind
        // it. The manager preserves focus that is already inside the panel
        // and otherwise moves it to the first composed focus target.
        this.focusOverlayAfterUpdate = true;
      } else if (wasEngaged === 'modal') {
        // Removing modal chrome while the still-open panel becomes inline or a popover
        // must preserve focus in that same panel. Only a real open -> closed
        // transition restores the opener.
        const restoreFocus = changed.has('open') && !this.open;
        this.deactivateOverlayChrome(restoreFocus);
      }
    }
    if (changed.has('open') && !this.open) {
      const opener = this.lastTrigger;
      const targets = this.returnTargets(opener);
      this.lastTrigger = undefined;
      if (!wasEngaged && targets.length > 0) {
        const active = activeFocusFromHost(this);
        if (active && composedContains(this, active)) {
          if (!focusFirstAvailable([...targets, ...targets.flatMap(closedOverlayTargetsFor)])) {
            if (opener && !opener.isConnected) focusFirstAvailable(targetNearRemoved(opener, this));
          }
          if (this.isConnected) {
            scheduleDeferredFocusReturn({
              host: this,
              candidates: () => this.returnTargets(opener),
              isCurrent: () => !this.open,
            });
          }
        }
      }
    }
  }

  // Runs after render (not willUpdate) so [part="panel"] has already landed
  // in the DOM before focusInitial() below can rely on it.
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.showOverlaySurface();
    this.syncPopover(changed.has('open'));
    // Not gated on `changed`: an engine may deliver the attribute callback for an element-reference
    // write while the first update is already rendering, and Lit drops that change record.
    this.syncHostDescription();
    // Presenting the surface can settle which element owns the dialog role.
    this.hostDescription?.refresh();
    if (changed.has('overlayBreakpoint') || changed.has('mode')) {
      this.observeAllocation();
    }
    if (!this.isFirstUpdate && changed.has('resolvedMode')) {
      // After the update completes, so a listener that assigns a property schedules a fresh
      // update instead of one inside this cycle.
      const mode = this.resolvedMode;
      this.scheduleAfterUpdate(() => {
        if (this.resolvedMode === mode) this.emit('lr-mode-change', { mode });
      }, 'responsive-mode-change');
    }
    // WebKit keeps the old style of header content that is shown or hidden while the panel is closed.
    if (!this.isFirstUpdate && changed.has('open') && this.open) {
      this.scheduleAfterUpdate(() => this.refreshHeader(), 'responsive-header');
    }
    if (this.focusOverlayAfterUpdate) {
      this.focusOverlayAfterUpdate = false;
      this.overlayHandle?.focusInitial();
    }
  }

  override connectedCallback(): void {
    this.connectionSerial += 1;
    super.connectedCallback();
    if (this.hasUpdated) {
      this.measureAllocation();
      this.syncNarrowQuery();
      if (this.shape === 'popover') this.requestUpdate();
    }
    this.observeAllocation();
    // A reconnect (e.g. a drag-and-drop reparent keeping this same element instance) fires
    // disconnectedCallback then connectedCallback synchronously with no update in between, so
    // willUpdate never reruns to notice overlay chrome that is still engaged -- resume it and
    // re-resolve the native modal surface for the new position. Chrome that is not engaged yet
    // (opened while detached, or a move across the breakpoint) engages once, in the pending update.
    this.modalSurface.reconnect({
      isOpen: () =>
        this.engaged === 'modal' &&
        this.open &&
        resolveResponsivePanelEffectiveMode(this.mode, this.belowBreakpoint) === 'overlay',
      overlay: () => this.overlayHandle,
      activate: () => this.activateOverlayChrome(),
    });
    if (this.hasUpdated) {
      this.queueOwnerMicrotask(() => this.refreshHeader());
    }
  }

  override disconnectedCallback(): void {
    const serial = this.connectionSerial;
    // Finish connection cleanup and suspend the overlay before modal teardown can flush a queued reconnect.
    this.resetOwnerRealmWork();
    this.releaseNarrowQuery?.();
    this.releaseNarrowQuery = undefined;
    this.popoverSurface.hide(false);
    this.popoverSurface.unlink();
    this.overlayHandle?.suspend();
    this.modalSurface.disconnect();
    super.disconnectedCallback();
    if (this.isConnected && this.connectionSerial !== serial) this.connectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    cancelDeferredFocusReturn(this);
    this.hostDescription?.adopted();
    this.allocation.refresh();
    this.resetOwnerRealmWork();
    // The opener belongs to the previous document; never return focus across documents.
    this.lastTrigger = undefined;
    // Connection in the new document owns measurement and observer setup.
  }

  private resetOwnerRealmWork(): void {
    this.ownerRealmGeneration += 1;
    this.allocationFrame.cancel();
    this.breakpointUnits.adopted();
    this.allocationInlineSize = undefined;
    this.resetHeaderObserver();
  }

  private observeAllocation(): void {
    if (!this.isConnected) return;
    this.breakpointUnits.configure(this.mode === 'auto' ? this.overlayBreakpoint : undefined);
  }

  private onBreakpointUnitChange(): void {
    if (this.mode !== 'auto') return;
    this.allocationFrame.schedule(() => {
      // Zero is the size of a hidden panel, which may be shown again by now.
      this.updateBrowserDerivedState(() => this.applyMeasuredInlineSize(this.allocationInlineSize || this.offsetWidth));
    });
  }

  private onAllocation(size: number): void {
    if (this.mode !== 'auto') return;
    if (!this.ownerDocument.defaultView?.ResizeObserver) {
      this.measureAllocation();
      return;
    }
    if (this.allocationInlineSize === size) return;
    this.allocationInlineSize = size;
    // A size can arrive while the hydration code still loads. It applies right after that render,
    // unless a newer measurement has replaced it by then.
    this.allocationFrame.schedule(() => this.updateBrowserDerivedState(() => {
      if (this.allocationInlineSize === size) this.applyMeasuredInlineSize(size);
    }));
  }

  private queueOwnerMicrotask(callback: VoidFunction): void {
    const ownerDocument = this.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    if (!ownerWindow || !this.isConnected) return;
    const generation = this.ownerRealmGeneration;
    const run = (): void => {
      if (
        this.ownerRealmGeneration !== generation ||
        !this.isConnected ||
        this.ownerDocument !== ownerDocument
      ) {
        return;
      }
      callback();
    };
    ownerWindow.queueMicrotask(run);
  }

  private activateOverlayChrome(): void {
    this.modalSurface.prepare();
    this.overlayHandle = activateOverlay({
      host: this,
      panel: () =>
        this.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null,
      onEscape: () => this.close('escape'),
      onBackdrop: () => this.close('backdrop'),
      ...this.focusReturn(),
      lockScroll: true,
      suspendWhenUnrendered: true,
    });
  }

  /** Where focus returns, by preference. A popover prefers its control, also in its narrow shape. */
  private returnTargets(opener: HTMLElement | undefined): HTMLElement[] {
    if (this.shape === 'popover') return this.popoverSurface.returnTargets(opener);
    return opener ? [opener] : [];
  }

  private focusReturn(): Pick<OverlayActivationOptions, 'restoreFocusTo' | 'deferredReturn'> {
    return {
      restoreFocusTo: this.shape === 'popover'
        ? () => this.returnTargets(this.lastTrigger).find((target) => isComposedFocusAvailable(target)) ?? null
        : this.lastTrigger ?? null,
      // Covers a target the host only re-shows after the close.
      deferredReturn: () => {
        const opener = this.lastTrigger;
        if (this.returnTargets(opener).length === 0) return undefined;
        return { candidates: () => this.returnTargets(opener), isCurrent: () => !this.open };
      },
    };
  }

  private deactivateOverlayChrome(restoreFocus = true): void {
    this.modalSurface.hide();
    this.nativeModal.prepare(false);
    this.overlayHandle?.deactivate({ restoreFocus });
    this.overlayHandle = undefined;
  }

  private showOverlaySurface(): void {
    if (!this.isConnected || this.engaged !== 'modal') return;
    // Reconcile registration against the newly rendered surface before using stack order.
    this.overlayHandle?.resume();
    this.modalSurface.show();
  }

  private syncPopover(opening: boolean): void {
    if (!this.isConnected) return;
    if (this.shape === 'popover') this.popoverSurface.link(this.effectiveMode === 'overlay' ? 'dialog' : null);
    else this.popoverSurface.unlink();
    if (this.engaged === 'popover') {
      this.popoverSurface.show({
        placement: rtlAwarePlacement(this.placement, this, this.effectiveDirection),
        distance: finiteNumber(this.distance, DEFAULT_DISTANCE),
      }, opening);
    }
    if (DEV_DIAGNOSTICS && this.engaged === 'modal' && !this.anchored) {
      devWarnOnce(
        'lr-responsive-panel:popover-anchor',
        '<lr-responsive-panel shape="popover"> found no element for `for` or `anchor`, so it opened as a modal panel.',
      );
    }
  }

  private measureAllocation(): void {
    if (this.mode !== 'auto') return;
    const inlineSize = this.offsetWidth;
    if (inlineSize > 0) {
      this.allocationInlineSize = inlineSize;
      this.applyMeasuredInlineSize(inlineSize);
    }
  }

  /** Applies an authoritative allocation measurement. Kept separate from observer delivery for
   * deterministic tests and reconnect/adoption reconciliation. */
  private applyMeasuredInlineSize(inlineSize: number): void {
    // Zero is no allocation at all (an undisplayed host or ancestor), not a narrow one: treating
    // it as below the breakpoint would flip a hidden sidebar into a fixed overlay it cannot leave.
    if (this.mode !== 'auto' || !Number.isFinite(inlineSize) || inlineSize <= 0) return;
    const resolved = resolveCssLength(this.overlayBreakpoint, { host: this });
    const breakpoint = Math.max(
      0,
      resolved !== undefined && Number.isFinite(resolved) ? resolved : DEFAULT_OVERLAY_BREAKPOINT_PX
    );
    this.belowBreakpoint = inlineSize <= breakpoint;
  }

  private refreshHeader(): void {
    const slot = this.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="header"]');
    if (slot) this.syncHeaderSlot(slot.assignedNodes());
  }

  private onHeaderSlotChange = (e: Event): void => {
    const slot = e.currentTarget as HTMLSlotElement;
    // A slot change can arrive while hydration completes; the header is read right after it.
    this.updateBrowserDerivedState(() => this.syncHeaderSlot(slot.assignedNodes()));
  };

  private syncHeaderSlot(assigned: Node[]): void {
    const result = this.headerText(assigned);
    this.headingText = result.text.trim() || undefined;
    this.resetHeaderObserver();
    if (!this.isConnected) return;
    for (const node of [...withForwardedNodes(assigned), ...result.traversedShadowRoots, ...result.referencedElements]) {
      this.headerObserver.observe(node, {
        attributes: true,
        attributeFilter: ['aria-hidden', 'aria-label', 'aria-labelledby', 'hidden', 'inert', 'slot'],
        childList: true,
        characterData: true,
        subtree: true,
      });
    }
  }

  private resetHeaderObserver(): void {
    this.headerObserver.clear();
  }

  private headerChildren(): Element[] {
    return Array.from(this.children).filter(el => attributeOf(el, 'slot') === 'header');
  }

  /** A slotted heading names the panel, whether it is a header element itself or sits inside a
   *  slotted wrapper beside other header content (a close button, say); otherwise the header's
   *  whole text does. */
  private headerText(nodes: readonly Node[]) {
    // The first heading in document order that is not hidden from assistive technology (by
    // `hidden`, `aria-hidden`, `inert` or its own `display: none`, on itself or an ancestor inside
    // the header) names the panel; a visible heading still wins even when blank.
    return composedAccessibilityTextResult(exposedHeading(nodes) ?? nodes, {
      ancestorBoundary: this.shadowRoot?.querySelector('slot[name="header"]') ?? this,
      skipRootAncestorValidation: true,
      requireRendered: false,
    });
  }

  /**
   * Close the panel. `reason` is forwarded as `lr-close` detail.reason --
   * built-in overlay triggers pass `'escape'`/`'backdrop'`; a consumer's own
   * close affordance (e.g. a footer button, or a docked panel's own toggle)
   * should call this directly with its own reason string. `lr-close-request` is a
   * cancelable, pre-mutation veto point: a listener calling
   * `preventDefault()` leaves the panel and any active overlay chrome open.
   * It fires in both presentations (see the class doc's `lr-close-request` note).
   * The overlay presentation returns focus to the trigger that opened it; the
   * inline presentation does so only when focus is still inside the panel as it
   * closes, and leaves focus alone everywhere else.
   */
  close(reason: LyraResponsivePanelCloseReason = 'api'): void {
    if (this.closeRequest.coalesce(false) || !this.open) return;
    const parent = this.parentNode;
    const document = this.ownerDocument;
    const connected = this.isConnected;
    let accepted = false;
    let request: Event;
    this.closeRequest.begin(false);
    try {
      request = requestThenCommit({
        requestDetail: { reason },
        emitRequest: (proposal, init: { cancelable: true }) => this.emit('lr-close-request', proposal, init),
        guard: this.openGuard,
        commit: () => { accepted = true; },
      });
      // A listener that opened the panel again and then called `close()` asks for this close.
      if (this.closeRequest.superseded(true)) accepted = !request.defaultPrevented;
    } finally {
      this.closeRequest.finish();
    }
    if (!accepted || !this.open) return;
    if (this.isConnected !== connected || this.parentNode !== parent || this.ownerDocument !== document) return;
    this.open = false;
    this.emit('lr-close', { reason });
  }

  /** Opens either presentation through the same `open` property as a controlled host write. */
  show(): void {
    this.open = true;
  }

  /** Alias of `close('api')`; the existing cancelable close request still applies. */
  hide(): void {
    this.close();
  }

  private onBackdropClick = (): void => {
    this.overlayHandle?.dismissBackdrop();
  };

  constructor() {
    super();
    new GlassScrollLayer(
      this,
      '[part="base"].overlay [part="panel"]',
      () => this.open && this.effectiveMode === 'overlay',
    );
    // The body is the scrollport between header and footer; text content has no tab stop of its own.
    trackScrollRegions(this, () => {
      const el = this.renderRoot.querySelector<HTMLElement>('[part="body"]');
      return [el && { el, name: this.accessibleName }];
    });
  }

  /** The overlay dialog's name, which also names the scrolling body: an explicitly empty host
   *  `aria-label`/`accessibleLabel` opts out, otherwise the first nonblank of the host label,
   *  `label`, the header text and the localized default. */
  private get accessibleName(): string {
    const authored = hostAriaLabel(this);
    if (authored === '' || (authored === null && this.accessibleLabel === '')) return '';
    return resolveAccessibleName(this, this.label, this.headingText, this.localize('responsivePanel')) ?? '';
  }

  override render(): TemplateResult {
    const overlay = this.effectiveMode === 'overlay';
    const modal = overlay && this.shownShape !== 'popover';
    const accessibleName = this.accessibleName;
    // Bound flush: an inherited preserving `white-space` would otherwise render the template's own
    // line breaks as blank lines around the header, body and footer content.
    return this.nativeModal.render(html`<div part="base" class=${overlay ? `overlay ${this.shownShape}` : 'inline'}
      >${modal
          ? html`<div part="backdrop" @click=${this.onBackdropClick}></div>`
          : nothing}<div
          part="panel"
          data-lr-glass-surface=${overlay ? 'scroll' : nothing}
          role=${overlay && !this.nativeModal.requested ? 'dialog' : nothing}
          aria-modal=${modal && !this.nativeModal.requested ? 'true' : nothing}
          aria-label=${overlay && !this.nativeModal.requested ? accessibleName : nothing}
          tabindex=${overlay ? '-1' : nothing}
        ><span class="glass-scroll-layer" aria-hidden="true"></span><div part="header" ?hidden=${!this.slotPresence.has('header')}
            ><slot name="header" @slotchange=${this.onHeaderSlotChange}></slot
          ></div
          ><div part="body"><slot></slot></div
          ><div part="footer" ?hidden=${!this.slotPresence.has('footer')}
            ><slot name="footer"></slot
          ></div
          >${this.nativeModal.renderHelperSlot()}</div
      ></div>`, { label: accessibleName });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-responsive-panel': LyraResponsivePanel;
  }
}
