import { AllocationObserverController, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { NativeModalCarrier } from '../../../internal/native-modal-carrier.js';
import { ModalSurfaceController } from '../../../internal/modal-surface-controller.js';
import { nativeModalCarrierStyles } from '../../../internal/native-modal-carrier.styles.js';
import {
  html,
  nothing,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { nextId } from '../../../internal/a11y.js';
import { normalizeLabel, resolveAccessibleName } from '../../../internal/accessible-name.js';
import { motionScrollBehavior, prefersReducedMotion } from '../../../internal/motion.js';
import { waitForTransitionSettle } from '../../../internal/css-motion-time.js';
import { composedParentElement } from '../../../internal/active-element.js';
import { resolveAccessibleTrigger } from '../../../internal/accessible-trigger.js';
import { isAriaTrue } from '../../../internal/aria-values.js';
import {
  acquireAriaOwnership,
  type AriaOwnershipLease,
} from '../../../internal/aria-ownership.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { resolveCssLength } from '../../../internal/css-length.js';
import { CSS_NUMBER_SOURCE } from '../../../internal/css-number.js';
import { cancelDeferredFocusReturn, type DeferredFocusReturnPass } from '../../../internal/deferred-focus-return.js';
import { isComposedFocusAvailable } from '../../../internal/focus-navigation.js';
import { menuIcon } from '../../../internal/icons.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { finiteNumber, finiteRange } from '../../../internal/numbers.js';
import {
  activateOverlay,
  composedContains,
  deepActiveElement,
  type OverlayHandle,
} from '../../../internal/overlay-manager.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { styles } from './page.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_skipToContent, LYRA_DEFAULT_toggleNavigation } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_navigation } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const RELATIVE_BREAKPOINT_RE = new RegExp(`^(?:${CSS_NUMBER_SOURCE})(r?em|v[wh])$`, 'i');
const STICKY_OFFSET_REGIONS = ['banner', 'header', 'subheader'] as const;

/** The Page presentation derived from its allocated inline size. */
export type PageView = 'mobile' | 'desktop';

/** The logical edge that owns navigation in either Page presentation. */
export type PageNavigationPlacement = 'start' | 'end';

const PAGE_VIEW = literalSetConverter<PageView>(['mobile', 'desktop'], 'desktop');
const PAGE_NAVIGATION_PLACEMENT = literalSetConverter<PageNavigationPlacement>(['start', 'end'], 'start');

interface CustomToggleOwnership {
  accessible: HTMLElement;
  accessibleAria?: AriaOwnershipLease;
  accessibleAuthoredLabel: string | null;
  hostAria: AriaOwnershipLease;
  hostAuthoredLabel: string | null;
}

export interface LyraPageEventMap {
  /** Cancelable proposed `navOpen` state; `preventDefault()` leaves `navOpen` unchanged. */
  'lr-nav-toggle-request': CustomEvent<{ open: boolean }>;
  /** Non-cancelable notification after an accepted request has changed `navOpen`. */
  'lr-nav-open-change': CustomEvent<{ open: boolean }>;
}

/**
 * `<lr-page>` — a semantic application/page shell that derives its mobile or desktop presentation
 * from its own allocated inline size. A single static navigation subtree participates in the
 * desktop grid and is promoted in place to a modal mobile drawer, so assigned nodes, component
 * instances, focus, form state, and scroll state are never cloned or replaced at a breakpoint.
 * The mobile drawer enters the browser top layer, remaining above fixed headers and outside
 * ancestor clipping or transformed containing blocks while the Page host stays in place.
 *
 * Each instance owns unique main/drawer/navigation IDs. Its skip link therefore targets its own
 * main landmark even when several Pages coexist. The default skip and navigation controls are
 * localized, and a host `aria-label` overrides the navigation landmark's localized name. While
 * nothing is assigned to `navigation`, `navigation-header` or `navigation-footer`, the navigation
 * wrapper exposes no landmark (like an empty aside or footer); it becomes the named landmark as
 * soon as content is assigned. Server markup keeps the landmark until the browser resolves the
 * slots. The default mobile toggle stays visible either way; set `disable-navigation-toggle` on a
 * shell without side navigation.
 * Replacement skip text and navigation-toggle glyph content remain visual only: their assigned
 * subtrees are inert and hidden from assistive technology, while skip text still names the outer
 * link.
 *
 * `disable-sticky` is a whitespace-token attribute accepting `banner`, `header`, `subheader`,
 * `menu`, and `aside`. A token only disables that region; unrelated sticky regions keep working.
 * Slotted controls carrying `data-toggle-nav` toggle the mobile drawer, matching the documented
 * light-DOM Page pattern without adding a stale `nav-state` property. Disabled, `aria-disabled`,
 * hidden, or inert ones are ignored, and a control inside a nested Page toggles only that Page.
 * The built-in mobile toggle keeps its localized `toggleNavigation` accessible name when it opens
 * the drawer and when Escape closes it. Its `aria-expanded` reflects the drawer state.
 * Every custom `navigation-toggle` and each composed descendant that actually receives focus
 * receive component-owned `aria-haspopup="dialog"`, synchronized `aria-expanded`, a localized
 * label when unnamed, and a relationship sourced from the real drawer. Current browsers expose
 * the Page host for that inward shadow relationship. Replacement, removal, and disconnect restore
 * exact authored baselines, including writes made while ownership was active. Disabled,
 * `aria-disabled`, hidden, or inert assigned controls do not toggle the drawer.
 *
 * Closing the mobile drawer returns focus to the control that opened it: the activated
 * `navigation-toggle`/`data-toggle-nav` control, or -- for `showNavigation()`/`navOpen` opened from
 * script -- whatever held focus outside the drawer when it opened. When that control cannot take
 * focus, the default navigation toggle, then the main landmark, receive it instead. The return is
 * attempted as the drawer closes and, when that attempt could not reach the opening control (a host
 * commonly hides its menu button while the drawer is open and re-shows it from its own render in
 * response to `lr-nav-toggle-request`), again once the close's update has completed and one
 * animation frame has passed. That second pass only acts while focus is still inside the closed
 * drawer, on the fallback the first attempt chose, or lost to `<body>` -- focus moved elsewhere in
 * the meantime is never taken back -- and it follows the same order. A reopen, or a disconnect,
 * abandons it.
 *
 * @customElement lr-page
 * @attr {string} disable-sticky - Whitespace-separated Page regions whose sticky positioning is
 *   disabled: `banner`, `header`, `subheader`, `menu`, and `aside`.
 * @slot - Main content.
 * @slot aside - Complementary content beside the main region.
 * @slot banner - A page-wide notice above the header.
 * @slot footer - Page-wide footer content.
 * @slot header - Primary page header content.
 * @slot main-footer - Content after the main body but inside the main landmark.
 * @slot main-header - Content before the main body but inside the main landmark.
 * @slot menu - A compact menu beside the main region.
 * @slot navigation - Primary navigation content.
 * @slot navigation-footer - Content after the navigation links.
 * @slot navigation-header - Content before the navigation links.
 * @slot navigation-toggle - Custom controls that toggle mobile navigation and each receive the
 * managed ARIA relationship described above.
 * @slot navigation-toggle-icon - Replaces the default toggle's menu glyph as inert, decorative
 *   visual content.
 * @slot skip-to-content - Replaces the localized skip-link text as inert visual content; its
 *   descriptive text names the outer skip link.
 * @slot subheader - A secondary header row.
 * @event lr-nav-toggle-request - A cancelable proposed `navOpen` state from `showNavigation()`,
 *   `hideNavigation()`, `toggleNavigation()`, an available navigation control (the default
 *   navigation-toggle button, a custom `navigation-toggle`, or a `data-toggle-nav` control), or a
 *   built-in dismissal (backdrop click, Escape). Call `preventDefault()` to leave `navOpen`
 *   unchanged.
 *   `detail: { open }`.
 * @event lr-nav-open-change - Non-cancelable notification after an accepted request has changed
 *   `navOpen`. Not fired when `navOpen` is set directly. `detail: { open }`.
 * @csspart aside - Wrapper for the `aside` slot and the complementary landmark.
 * @csspart banner - Wrapper for the `banner` slot.
 * @csspart base - Compatibility name for the root Page wrapper; use `page`.
 * @csspart body - Desktop grid/mobile stack containing menu, navigation, main, and aside.
 * @csspart dialog-wrapper - Mobile backdrop and drawer positioning layer; display-contents on desktop.
 * @csspart drawer - Navigation's modal surface on mobile; display-contents on desktop.
 * @csspart footer - Page-wide footer landmark.
 * @csspart header - Primary page header landmark.
 * @csspart main - The unique main landmark.
 * @csspart main-content - Wrapper for the default slot.
 * @csspart main-footer - Wrapper for the `main-footer` slot.
 * @csspart main-header - Wrapper for the `main-header` slot.
 * @csspart menu - Wrapper for the `menu` slot.
 * @csspart navigation - The primary navigation landmark.
 * @csspart navigation-desktop - Desktop compatibility name on the same node as `navigation`.
 * @csspart navigation-footer - Wrapper for the `navigation-footer` slot.
 * @csspart navigation-header - Wrapper for the `navigation-header` slot.
 * @csspart navigation-toggle - The default mobile navigation button.
 * @csspart navigation-toggle-icon - The default button's icon wrapper.
 * @csspart page - Root Page wrapper; the same node as `base`.
 * @csspart skip-to-content - The focus-revealed skip link.
 * @csspart subheader - Wrapper for the `subheader` slot.
 * @cssprop [--lr-page-aside-width=auto] - Desktop aside column width.
 * @cssprop [--lr-page-banner-height=0px] - Minimum banner height and default sticky offset.
 * @cssprop [--lr-page-header-height=0px] - Minimum header height and default sticky offset.
 * @cssprop [--lr-page-header-position=sticky] - CSS `position` of `[part~="header"]` (defaults to
 *   `sticky` while header stickiness is active, or `static` when `disable-sticky` includes `header`).
 * @cssprop [--lr-page-main-width=1fr] - Desktop main column width.
 * @cssprop [--lr-page-menu-width=auto] - Desktop menu column width.
 * @cssprop [--lr-page-subheader-height=0px] - Minimum subheader height and default sticky offset.
 * Interaction-state properties below are resolved as inline fallbacks, so setting one on the Page
 * or any ancestor themes only its named target without replacing shared design tokens.
 * @cssprop [--lr-page-skip-to-content-hover-bg=var(--lr-color-brand-quiet)] - Background of the
 *   hovered skip link.
 * @cssprop [--lr-page-skip-to-content-hover-color=var(--lr-color-brand)] - Text color of the
 *   hovered skip link.
 * @cssprop [--lr-page-skip-to-content-active-bg=color-mix(in oklab, var(--lr-page-skip-to-content-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Background of the pressed skip link.
 * @cssprop [--lr-page-skip-to-content-active-color=var(--lr-color-brand)] - Text color of the
 *   pressed skip link.
 * @cssprop [--lr-page-navigation-toggle-hover-bg=var(--lr-color-brand-quiet)] - Background of a
 *   hovered default or slotted navigation toggle.
 * @cssprop [--lr-page-navigation-toggle-hover-color=var(--lr-color-brand)] - Text color of a
 *   hovered default or slotted navigation toggle.
 * @cssprop [--lr-page-navigation-toggle-active-bg=color-mix(in oklab, var(--lr-page-navigation-toggle-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Background of a pressed default or slotted navigation toggle.
 * @cssprop [--lr-page-navigation-toggle-active-color=var(--lr-color-brand)] - Text color of a
 *   pressed default or slotted navigation toggle.
 * @cssprop [--lr-page-navigation-backdrop-bg=var(--lr-color-overlay)] - Background of the open
 *   mobile navigation backdrop.
 * @cssprop [--lr-page-navigation-drawer-bg=var(--lr-overlay-surface, var(--lr-color-surface-container-highest))] - Background of the
 *   mobile navigation drawer.
 * @cssprop [--lr-page-navigation-drawer-shadow=var(--lr-overlay-shadow-modal, var(--lr-shadow-l))] - Shadow of the mobile
 *   navigation drawer.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-highest)] - Shared modal surface
 *   fill behind the navigation drawer hook, so one declaration retints it with lr-dialog.
 * @cssprop [--lr-overlay-shadow-modal=var(--lr-shadow-l)] - Shared modal elevation behind the navigation drawer hook.
 * @cssprop [--lr-page-banner-bg=var(--lr-color-surface)] - Opaque background of the sticky banner,
 *   so scrolled content never shows through; unpainted when `disable-sticky` names `banner`.
 * @cssprop [--lr-page-header-bg=var(--lr-color-surface)] - Opaque background of the sticky header,
 *   so scrolled content never shows through; unpainted when `disable-sticky` names `header`.
 * @cssprop [--lr-page-subheader-bg=var(--lr-color-surface)] - Opaque background of the sticky
 *   subheader, so scrolled content never shows through; unpainted when `disable-sticky` names
 *   `subheader`.
 * @cssprop [--lr-page-menu-bg=var(--lr-color-surface)] - Opaque background of the sticky menu, so
 *   scrolled content never shows through; unpainted when `disable-sticky` names `menu`.
 * @cssprop [--lr-page-aside-bg=var(--lr-color-surface)] - Opaque background of the sticky aside, so
 *   scrolled content never shows through; unpainted when `disable-sticky` names `aside`.
 * @cssprop [--aside-width] - Web Awesome alias for `--lr-page-aside-width`.
 * @cssprop [--banner-height] - Web Awesome alias for `--lr-page-banner-height`.
 * @cssprop [--header-height] - Web Awesome alias for `--lr-page-header-height`.
 * @cssprop [--main-width] - Web Awesome alias for `--lr-page-main-width`.
 * @cssprop [--menu-width] - Web Awesome alias for `--lr-page-menu-width`.
 * @cssprop [--subheader-height] - Web Awesome alias for `--lr-page-subheader-height`.
 * @status stable
 * @since 8.0.0
 */
export class LyraPage extends LyraElement<LyraPageEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    navigation: LYRA_DEFAULT_navigation,
    skipToContent: LYRA_DEFAULT_skipToContent,
    toggleNavigation: LYRA_DEFAULT_toggleNavigation,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static readonly knownUnobservedAttributes: readonly string[] = ['disable-sticky'];

  private readonly navOpenGuard = new VetoWriteGuard();
  private _navOpen = false;
  private requestingNavOpen = false;

  static override styles = [LyraElement.styles, nativeModalCarrierStyles, styles];

  constructor() {
    super();
    // The accessor-backed defaults still reflect.
    this.requestUpdate('view', undefined);
    this.requestUpdate('navigationPlacement', undefined);
  }

  /** Presentation derived from the Page's allocated inline size. It begins at `desktop` so server
   * output is deterministic, then reflects the first live allocation measurement. Unsupported
   * values normalize to `desktop`, and an unsupported attribute is rewritten to the normalized
   * value. */
  @property({ reflect: true, converter: PAGE_VIEW })
  get view(): PageView {
    return this._view;
  }
  set view(next: PageView) {
    const normalized = PAGE_VIEW.normalizeReflected(this, 'view', next);
    const old = this._view;
    if (old === normalized) return;
    this._view = normalized;
    this.requestUpdate('view', old);
  }
  private _view: PageView = 'desktop';

  /** Whether mobile navigation is open. Desktop navigation remains visible independently.
   * @default false */
  @property({ type: Boolean, attribute: 'nav-open', reflect: true })
  get navOpen(): boolean {
    return this._navOpen;
  }
  set navOpen(value: boolean) {
    markVetoGuardWrite(this.navOpenGuard);
    this._navOpen = Boolean(value);
  }

  /** Allocation breakpoint in pixels, host `em`, root `rem`, or owner-window `vw` and `vh`.
   * Invalid lengths fall back to `768px`. */
  @property({ attribute: 'mobile-breakpoint' }) mobileBreakpoint = '768px';

  /** Uses the rendered block sizes of sticky banner, header and subheader regions for offsets.
   * Height tokens set the minima and supply offsets until measurement is available. */
  @property({ type: Boolean, attribute: 'auto-sticky-offsets', reflect: true })
  autoStickyOffsets = false;

  /** Whitespace-separated Page regions whose sticky positioning is disabled: `banner`, `header`,
   *  `subheader`, `menu`, and `aside`, in any order. `null` (the default) keeps every region
   *  sticky. Reads and writes the `disable-sticky` attribute directly, which the styles key off. */
  get disableSticky(): string | null {
    return this.getAttribute('disable-sticky');
  }
  set disableSticky(value: string | null | undefined) {
    if (value == null) this.removeAttribute('disable-sticky');
    else this.setAttribute('disable-sticky', String(value));
  }

  /** Accepted for migrated markup and reflected to `nonce`; it changes nothing. The Page injects
   *  no `<style>` or `<script>` element: its styles are constructable stylesheets, which a
   *  `style-src` nonce does not govern. */
  @property({ reflect: true }) override nonce!: string;

  /** Logical edge occupied by desktop navigation and the mobile drawer. Unsupported values
   * normalize to `start`, which is also the edge used while the attribute is absent; an unsupported
   * attribute is rewritten to the normalized value. */
  @property({ attribute: 'navigation-placement', reflect: true, converter: PAGE_NAVIGATION_PLACEMENT })
  get navigationPlacement(): PageNavigationPlacement {
    return this._navigationPlacement;
  }
  set navigationPlacement(next: PageNavigationPlacement) {
    const normalized = PAGE_NAVIGATION_PLACEMENT.normalizeReflected(this, 'navigation-placement', next);
    const old = this._navigationPlacement;
    if (old === normalized) return;
    this._navigationPlacement = normalized;
    this.requestUpdate('navigationPlacement', old);
  }
  private _navigationPlacement: PageNavigationPlacement = 'start';

  /** Hides the default mobile toggle. Slotted `data-toggle-nav` controls remain available. */
  @property({
    type: Boolean,
    attribute: 'disable-navigation-toggle',
    reflect: true,
  })
  disableNavigationToggle = false;

  /** Turns `[part~="main"]` and `[part~="main-content"]` into full-height flex columns with
   *  `min-block-size: 0` so full-height workspace content fills the remaining page height without
   *  overflowing. Reflects as `fill-main`.
   *  @default false */
  @property({ type: Boolean, attribute: 'fill-main', reflect: true })
  fillMain = false;

  /** Host-level accessible-name override forwarded to the internal navigation landmark. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  private readonly mainId = nextId('page-main');
  private readonly navigationId = nextId('page-navigation');
  private readonly drawerId = nextId('page-drawer');
  private readonly skipTargetId = nextId('page-skip-target');
  private readonly skipLabelId = nextId('page-skip-label');
  /** SSR-reachable native fragment relationship; private so it does not invent another IDL API. */
  @property({ attribute: 'id', reflect: true }) private fragmentTargetId:
    | string
    | null = this.getAttribute('id') || this.skipTargetId;
  /** SSR-reachable native focusability for the fragment target. */
  @property({ attribute: 'tabindex', reflect: true }) private fragmentTabIndex:
    | string
    | null = this.getAttribute('tabindex') ?? '-1';
  private readonly allocation = new AllocationObserverController(this, {
    extra: () => this.allocationMetric ?? null,
    onInlineSize: (size, target) => this.onAllocation(size, target),
  });
  private readonly stickyOffsets = new OwnedResizeObserver(this, (entries) => {
    const style = this.pageElement.style;
    for (const entry of entries) {
      const size = finiteNumber(entry.borderBoxSize?.[0]?.blockSize ?? -1, -1);
      if (size >= 0) {
        const region = entry.target.getAttribute('part');
        style.setProperty(`--_lr-page-${region}-measured-size`, `${size}px`);
      }
    }
  });
  private allocationMeasured = false;
  private allocationInlineSize?: number;
  private allocationBreakpoint?: number;
  private allocationMetric?: HTMLElement;
  private allocationMetricInlineSize?: number;
  private readonly allocationFrame = new OwnedFrame(this);
  private readonly slotPresence = new SlotPresenceController(this);
  @state() private navWrapperHidden = true;
  private navHideToken = 0;
  private navHideSettle?: { cancel(): void };
  private resizeView?: Window;
  private overlayHandle?: OverlayHandle;
  private readonly nativeModal = new NativeModalCarrier(this, {
    onCancel: () => { if (this.overlayHandle?.isTopmost()) this.hideNavigation(); },
    onUnexpectedClose: () => {
      if (this.overlayHandle?.isTopmost()) this.hideNavigation();
      if (this.navOpen && this.view === 'mobile') this.modalSurface.show();
    },
  });
  private readonly modalSurface = new ModalSurfaceController(
    this,
    this.nativeModal,
    () => this.shadowRoot?.querySelector<HTMLElement>('[part="dialog-wrapper"]') ?? null,
  );
  // Idrefs do not cross the shadow boundary: project the host aria-describedby targets onto the
  // open drawer's dialog owner, following later reference and target changes live.
  private readonly hostDescription = new HostDescriptionController(this, () =>
    this.view === 'mobile' && this.navOpen
      ? this.renderRoot.querySelector<HTMLElement>('[data-native-modal-carrier]') ?? this.drawerElement
      : null);
  private navigationTriggerOwner?: HTMLElement;
  /** Whether the opening control is an assigned `navigation-toggle`, whose replacement retargets
   *  the focus return to the current first custom toggle. */
  private navigationTriggerIsCustomToggle = false;
  /** Whatever held focus outside the drawer when it opened -- the return target of a drawer opened
   *  from script, and the deferred return's candidate when no toggle owns the open. */
  private navigationOpener: HTMLElement | null = null;
  private customToggle?: HTMLElement;
  private customToggles: HTMLElement[] = [];
  private readonly customToggleOwnership = new Map<
    HTMLElement,
    CustomToggleOwnership
  >();

  @query('[part~="main"]') private mainElement?: HTMLElement;
  @query('[part~="drawer"]') private drawerElement!: HTMLElement | null;
  @query('[part~="page"]') private pageElement!: HTMLElement;

  /** Counts connections, so a teardown can tell that a reconnect ran inside it. */
  private connectionSerial = 0;

  override connectedCallback(): void {
    this.connectionSerial++;
    super.connectedCallback();
    this.allocationMeasured = false;
    this.measureAllocation();
    this.observeAllocation();
    if (this.hasUpdated && this.autoStickyOffsets) this.observeStickyOffsets();
    // A same-instance reconnect runs no update between the two callbacks. The shared modal
    // reconnect re-resolves the native carrier for the new position, re-renders, restores the
    // overlay registration, and presents the drawer once that update lands; a superseded
    // reconnect never presents.
    this.modalSurface.reconnect({
      isOpen: () => this.view === 'mobile' && this.navOpen,
      overlay: () => this.overlayHandle,
      activate: () => this.syncOverlay(),
    });
    if (this.hasUpdated)
      queueMicrotask(() => this.isConnected && this.syncCustomToggle());
  }

  override disconnectedCallback(): void {
    const serial = this.connectionSerial;
    this.modalSurface.disconnect();
    this.clearStickyOffsets();
    this.allocationMetric?.remove();
    this.allocationMetric = undefined;
    this.allocationMetricInlineSize = undefined;
    this.allocationInlineSize = undefined;
    this.allocationBreakpoint = undefined;
    this.allocationFrame.cancel();
    this.resizeView?.removeEventListener('resize', this.onWindowResize);
    this.resizeView = undefined;
    this.overlayHandle?.suspend();
    this.navHideToken++;
    this.cancelNavHideSettle();
    this.navWrapperHidden = true;
    cancelDeferredFocusReturn(this);
    this.releaseCustomToggleA11y();
    super.disconnectedCallback();
    // A same-document move queues both reactions; DOM writes made by this teardown can run the
    // pending connect inside it (engine-dependent), which the rest of this teardown then undoes,
    // leaving a connected Page with disconnected render parts and a drawer that never presents.
    // Connect again once the teardown is complete.
    if (this.isConnected && this.connectionSerial !== serial) this.connectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.navHideToken++;
    this.cancelNavHideSettle();
    this.navWrapperHidden = true;
    this.clearStickyOffsets();
    this.hostDescription.adopted();
    // Openers belong to the previous document; returning focus there would reach across documents.
    this.forgetForeignOpeners();
  }

  /** Drops recorded drawer openers that no longer share this Page's document. */
  private forgetForeignOpeners(): void {
    if (this.navigationOpener && this.navigationOpener.ownerDocument !== this.ownerDocument) {
      this.navigationOpener = null;
    }
    if (this.navigationTriggerOwner && this.navigationTriggerOwner.ownerDocument !== this.ownerDocument) {
      this.navigationTriggerOwner = undefined;
      this.navigationTriggerIsCustomToggle = false;
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // An empty shadow tree may have no intrinsic width until its slots render.
    // A positive connection measurement already classified the first render.
    if (!this.allocationMeasured) this.measureAllocation();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.hasUpdated && changed.has('mobileBreakpoint')) {
      this.allocationBreakpoint = undefined;
      this.measureAllocation();
    }
    // A Page connected inside a host whose slots had not rendered yet measured nothing; classify it
    // before the first render so the view is not corrected by a second update.
    if (!this.hasUpdated && !this.allocationMeasured) this.measureAllocation();
    if (this.view === 'mobile' && this.navOpen && !this.overlayHandle) this.modalSurface.prepare();
    if (this.view !== 'mobile' || !this.navOpen) {
      this.modalSurface.hide();
      this.nativeModal.prepare(false);
    }
    if (this.view === 'mobile' && this.navOpen) {
      this.navHideToken++;
      this.cancelNavHideSettle();
      if (this.navWrapperHidden && this.hasUpdated && !prefersReducedMotion(this)) {
        const wrapper = this.renderRoot?.querySelector<HTMLElement>('[part~="dialog-wrapper"]');
        if (wrapper?.hidden) {
          wrapper.hidden = false;
          // Flush the parked off-edge drawer transform before `[nav-open]` reflects so the enter slide animates.
          void this.drawerElement?.offsetWidth;
        }
      }
      this.navWrapperHidden = false;
    } else if (this.view !== 'mobile' || !this.hasUpdated || changed.has('view')) {
      this.navHideToken++;
      this.cancelNavHideSettle();
      this.navWrapperHidden = true;
    }
    if (changed.has('fragmentTargetId') && !this.fragmentTargetId) {
      this.fragmentTargetId = this.skipTargetId;
    }
    if (changed.has('fragmentTabIndex') && this.fragmentTabIndex === null) {
      this.fragmentTabIndex = '-1';
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (changed.has('mobileBreakpoint')) this.observeAllocation();
    if (changed.has('autoStickyOffsets')) {
      if (this.autoStickyOffsets && this.isConnected) this.observeStickyOffsets();
      else this.clearStickyOffsets();
    }
    if (this.view === 'mobile' && this.navOpen) this.modalSurface.show();
    const deactivatingOverlay =
      this.overlayHandle !== undefined &&
      (!this.isConnected || this.view !== 'mobile' || !this.navOpen);
    if (deactivatingOverlay) {
      // The live focus-return resolver runs during deactivation after modal inerting is removed.
      // Re-resolve the custom control immediately afterwards so its closed-state ARIA ownership
      // also moves from the temporarily inert wrapper to the real composed focus target.
      this.syncOverlay(changed);
      this.syncCustomToggle();
    } else {
      this.syncCustomToggle();
      this.syncOverlay(changed);
    }
    if (this.view === 'mobile' && !this.navOpen && !this.navWrapperHidden) {
      if (this.isConnected) void this.settleNavWrapperHidden();
      else this.navWrapperHidden = true;
    }
  }

  private async settleNavWrapperHidden(): Promise<void> {
    const token = ++this.navHideToken;
    this.cancelNavHideSettle();
    await this.updateComplete;
    if (token !== this.navHideToken || this.view !== 'mobile' || this.navOpen) return;
    const settle = waitForTransitionSettle(
      this.drawerElement ?? this.renderRoot.querySelector<HTMLElement>('[part~="dialog-wrapper"]'),
      this,
      { reducedMotion: prefersReducedMotion(this) },
    );
    this.navHideSettle = settle;
    await settle.finished;
    if (this.navHideSettle === settle) this.navHideSettle = undefined;
    if (token !== this.navHideToken || this.view !== 'mobile' || this.navOpen) return;
    this.navWrapperHidden = true;
  }

  private cancelNavHideSettle(): void {
    const settle = this.navHideSettle;
    this.navHideSettle = undefined;
    settle?.cancel();
  }

  private observeStickyOffsets(): void {
    for (const region of STICKY_OFFSET_REGIONS) {
      this.stickyOffsets.observe(this.pageElement.querySelector(`[part="${region}"]`)!, { box: 'border-box' });
    }
  }

  private clearStickyOffsets(): void {
    this.stickyOffsets.clear();
    const style = this.pageElement?.style;
    if (!style) return;
    for (const region of STICKY_OFFSET_REGIONS) {
      style.removeProperty(`--_lr-page-${region}-measured-size`);
    }
  }

  private get allocationBreakpointUnit(): string | undefined {
    return typeof this.mobileBreakpoint === 'string'
      ? RELATIVE_BREAKPOINT_RE.exec(this.mobileBreakpoint.trim())?.[1]?.toLowerCase()
      : undefined;
  }

  private observeAllocationMetric(unit: string | undefined): void {
    // Measure rem in the document itself. A root font change need not invalidate rem styles
    // inside a shadow tree whose host has an explicit font size.
    const parent = unit === 'rem' ? this.ownerDocument.body ?? this.ownerDocument.documentElement
      : unit === 'em' ? this.renderRoot : undefined;
    if (this.allocationMetric?.parentNode === parent) return;
    if (this.allocationMetric) {
      this.allocationMetric.remove();
      this.allocationMetric = undefined;
    }
    this.allocationMetricInlineSize = undefined;
    if (parent) {
      const metric = this.ownerDocument.createElement('span');
      metric.setAttribute('aria-hidden', 'true');
      metric.style.cssText = 'all:initial;position:fixed;inset-block-start:0;inset-inline-start:0;block-size:0;overflow:hidden;visibility:hidden;pointer-events:none;font-size:inherit';
      metric.style.inlineSize = unit === 'rem' ? '1rem' : '1em';
      parent.appendChild(metric);
      this.allocationMetric = metric;
    }
  }

  private observeAllocation(): void {
    if (!this.isConnected) return;
    this.resizeView?.removeEventListener('resize', this.onWindowResize);
    this.resizeView = undefined;
    const view = this.ownerDocument.defaultView;
    const unit = this.allocationBreakpointUnit;
    if (view?.ResizeObserver && (unit === 'vw' || unit === 'vh')) {
      this.resizeView = view;
      view.addEventListener('resize', this.onWindowResize);
    }
    this.observeAllocationMetric(unit);
    this.allocation.refresh();
  }

  private onAllocation(size: number, target: Element): void {
    if (!this.ownerDocument.defaultView?.ResizeObserver) {
      this.measureAllocation();
      return;
    }
    if (target === this) {
      if (this.allocationInlineSize === size) return;
      this.allocationInlineSize = size;
    } else {
      if (this.allocationMetricInlineSize === size) return;
      this.allocationMetricInlineSize = size;
      this.allocationBreakpoint = this.resolveAllocationBreakpoint();
    }
    this.allocationFrame.schedule(() => {
      if (this.allocationInlineSize !== undefined) this.applyMeasuredInlineSize(this.allocationInlineSize, true);
    });
  }

  private readonly onWindowResize = (): void => this.measureAllocation();

  private measureAllocation(): void {
    const width = this.offsetWidth;
    if (width > 0) {
      this.allocationMeasured = true;
      this.allocationInlineSize = width;
      this.allocationFrame.cancel();
      this.applyMeasuredInlineSize(width);
    }
  }

  private resolveAllocationBreakpoint(): number {
    const resolved = resolveCssLength(this.mobileBreakpoint, { host: this });
    return Math.max(0, resolved !== undefined && Number.isFinite(resolved) ? resolved : 768);
  }

  /** Classifies an authoritative allocation. Observer frames reuse the threshold from the latest
   * metric delivery. Explicit measurements resolve it against the current owner and styles. */
  private applyMeasuredInlineSize(width: number, reuseBreakpoint = false): void {
    if (!Number.isFinite(width) || width < 0) return;
    const breakpoint = (reuseBreakpoint ? this.allocationBreakpoint : undefined) ?? this.resolveAllocationBreakpoint();
    this.allocationBreakpoint = breakpoint;
    const next: PageView = width <= breakpoint ? 'mobile' : 'desktop';
    if (next !== this.view) this.view = next;
  }

  private syncOverlay(changed?: PropertyValues<this>): void {
    const shouldBeActive =
      this.isConnected && this.view === 'mobile' && this.navOpen;
    if (shouldBeActive) {
      if (this.overlayHandle?.isActive()) {
        this.overlayHandle.resume();
        if (this.navigationTriggerOwner) {
          this.overlayHandle.updateRestoreFocusTo(
            this.resolveNavigationRestoreTarget
          );
        }
        return;
      }
      const active = deepActiveElement(this.ownerDocument);
      this.navigationOpener =
        active &&
        typeof (active as HTMLElement).focus === 'function' &&
        !(this.drawerElement && composedContains(this.drawerElement, active))
          ? (active as HTMLElement)
          : null;
      this.overlayHandle = activateOverlay({
        host: this,
        panel: () => this.drawerElement,
        modalRoot: () => this.drawerElement,
        onEscape: () => this.hideNavigation(),
        onBackdrop: () => this.hideNavigation(),
        ...(this.navigationTriggerOwner
          ? { restoreFocusTo: this.resolveNavigationRestoreTarget }
          : {}),
        lockScroll: true,
        suspendWhenUnrendered: true,
        deferredReturn: this.navigationDeferredReturn,
      });
      this.overlayHandle.focusInitial();
      return;
    }

    if (this.overlayHandle) {
      const restoreFocus = Boolean(changed?.has('navOpen') && !this.navOpen);
      // The synchronous attempt keeps the established timing whenever the opening control can
      // already take focus; the deferred pass covers one the host only re-shows afterward.
      this.overlayHandle.deactivate({ restoreFocus });
      this.overlayHandle = undefined;
    }
    if (!this.navOpen) {
      this.navigationTriggerOwner = undefined;
    }
  }

  /** The drawer's deferred focus return: retries it once the host has reacted to the close -- see the class
   *  doc. Candidates are resolved when the pass runs, in the synchronous return's own order. */
  private readonly navigationDeferredReturn = (): DeferredFocusReturnPass | undefined => {
    this.forgetForeignOpeners();
    const owner = this.navigationTriggerOwner;
    const opener = owner ? null : this.navigationOpener;
    this.navigationOpener = null;
    if (!owner && !opener) return undefined;
    return {
      candidates: () => [
        owner?.isConnected ? resolveAccessibleTrigger(owner) : null,
        opener,
        this.disableNavigationToggle
          ? null
          : this.renderRoot.querySelector<HTMLElement>(
              '[part~="navigation-toggle"]'
            ),
        this.mainElement,
      ],
      stranded: (active) =>
        !!this.drawerElement && composedContains(this.drawerElement, active),
      isCurrent: () => !this.navOpen,
    };
  };

  /** Resolves only after overlay cleanup has released Page-owned inerting. A disappearing opening
   * owner falls back deterministically without changing the captured-focus behavior of a drawer
   * opened programmatically. */
  private readonly resolveNavigationRestoreTarget = (): HTMLElement | null => {
    const owner = this.navigationTriggerOwner;
    if (owner?.isConnected && owner.ownerDocument === this.ownerDocument) {
      const accessible = resolveAccessibleTrigger(owner);
      if (isComposedFocusAvailable(accessible)) return accessible;
    }
    const builtIn = this.disableNavigationToggle
      ? null
      : this.renderRoot.querySelector<HTMLElement>(
          '[part~="navigation-toggle"]'
        );
    if (builtIn && isComposedFocusAvailable(builtIn)) return builtIn;
    return this.mainElement && isComposedFocusAvailable(this.mainElement)
      ? this.mainElement
      : null;
  };

  private syncCustomToggle(): void {
    // Every caller runs after the first render (an update, a slotchange or a rendered control's
    // click), so the slot exists.
    const slot = this.shadowRoot!.querySelector<HTMLSlotElement>(
      'slot[name="navigation-toggle"]'
    )!;
    // With no assigned light-DOM node, assignedElements({ flatten: true }) may return the fallback
    // shadow button. That control is rendered declaratively and must not enter the custom-toggle
    // ownership lifecycle below. Every assigned custom control is otherwise an equal trigger:
    // leaving later controls actionable but semantically stale would create conflicting disclosure
    // buttons for the same drawer.
    const nextToggles = slot.assignedElements({ flatten: true }).filter(
      (candidate): candidate is HTMLElement =>
        candidate.nodeType === 1 && candidate.getRootNode() !== this.shadowRoot
    );
    const previous = this.customToggle;
    this.customToggles = nextToggles;
    this.customToggle = nextToggles[0];

    const nextToggleSet = new Set(nextToggles);
    for (const [host, ownership] of this.customToggleOwnership) {
      if (nextToggleSet.has(host)) continue;
      ownership.accessibleAria?.release();
      ownership.hostAria.release();
      this.customToggleOwnership.delete(host);
    }

    const localizedLabel = this.localize('toggleNavigation');
    // Assigned toggles come from the rendered toggle slot, so the drawer beside it is rendered too.
    const drawer = this.drawerElement!;

    for (const host of nextToggles) {
      const accessible = resolveAccessibleTrigger(host);
      let ownership = this.customToggleOwnership.get(host);
      if (!ownership) {
        ownership = {
          accessible,
          accessibleAuthoredLabel: accessible.getAttribute('aria-label'),
          hostAria: acquireAriaOwnership(null, {}),
          hostAuthoredLabel: host.getAttribute('aria-label'),
        };
        this.customToggleOwnership.set(host, ownership);
      } else if (accessible !== ownership.accessible) {
        ownership.accessibleAria?.release();
        ownership.accessibleAria = undefined;
        ownership.accessible = accessible;
        ownership.accessibleAuthoredLabel = accessible.getAttribute('aria-label');
      }

      ownership.hostAria.update(host, {
        attributes: {
          'aria-haspopup': 'dialog',
          'aria-expanded': this.navOpen ? 'true' : 'false',
          'aria-label': normalizeLabel(ownership.hostAuthoredLabel) ?? localizedLabel,
        },
        controls: [drawer],
      });

      const distinctAccessible = accessible === host ? null : accessible;
      const accessibleContribution = {
        attributes: {
          'aria-haspopup': 'dialog',
          'aria-expanded': this.navOpen ? 'true' : 'false',
          'aria-label':
            normalizeLabel(ownership.accessibleAuthoredLabel) ??
            normalizeLabel(ownership.hostAuthoredLabel) ??
            localizedLabel,
        },
        controls: [drawer],
      };
      if (ownership.accessibleAria) {
        ownership.accessibleAria.update(
          distinctAccessible,
          accessibleContribution
        );
      } else {
        ownership.accessibleAria = acquireAriaOwnership(
          distinctAccessible,
          accessibleContribution
        );
      }
    }

    // Only a custom toggle that left the slot retargets; a data-toggle-nav or built-in opener is
    // never assigned to it and keeps owning the focus return.
    if (
      this.navOpen &&
      this.navigationTriggerOwner &&
      this.navigationTriggerIsCustomToggle &&
      !nextToggles.includes(this.navigationTriggerOwner)
    ) {
      this.navigationTriggerOwner = this.customToggle;
      this.overlayHandle?.updateRestoreFocusTo(
        this.resolveNavigationRestoreTarget
      );
    } else if (
      this.navOpen &&
      previous &&
      this.navigationTriggerOwner === previous
    ) {
      this.overlayHandle?.updateRestoreFocusTo(
        this.resolveNavigationRestoreTarget
      );
    }
  }

  private releaseCustomToggleA11y(): void {
    for (const ownership of this.customToggleOwnership.values()) {
      ownership.accessibleAria?.release();
      ownership.hostAria.release();
    }
    this.customToggleOwnership.clear();
    this.customToggle = undefined;
    this.customToggles = [];
  }

  /** Whether a navigation control cannot act: it, the element that takes its focus, or any of its
   *  composed ancestors up to this Page's own shadow tree is hidden, inert, disabled (including a
   *  custom element's `disabled` attribute or property, which `:disabled` does not match) or
   *  marked unavailable for assistive technology. */
  private isUnavailableCustomToggle(trigger: HTMLElement): boolean {
    const unavailable = (candidate: Element): boolean =>
      candidate.hasAttribute('hidden') ||
      candidate.hasAttribute('inert') ||
      candidate.hasAttribute('disabled') ||
      (candidate as Element & { disabled?: unknown }).disabled === true ||
      candidate.matches(':disabled') ||
      isAriaTrue(candidate.getAttribute('aria-hidden')) ||
      isAriaTrue(candidate.getAttribute('aria-disabled'));
    if (unavailable(resolveAccessibleTrigger(trigger))) return true;
    for (
      let node: Element | null = trigger;
      node && node !== this && node.getRootNode() !== this.shadowRoot;
      node = composedParentElement(node)
    ) {
      if (unavailable(node)) return true;
    }
    return false;
  }

  private rememberTriggerAndToggle(trigger: HTMLElement): void {
    this.syncCustomToggle();
    if (!this.navOpen) {
      this.navigationTriggerOwner = trigger;
      this.navigationTriggerIsCustomToggle = this.customToggles.includes(trigger);
    }
    this.toggleNavigation();
  }

  private readonly onDefaultToggleClick = (event: MouseEvent): void => {
    this.rememberTriggerAndToggle(event.currentTarget as HTMLElement);
  };

  private readonly onToggleSlotClick = (event: MouseEvent): void => {
    // The assigned toggle itself, found by identity: a toggle forwarded through another
    // component's slot carries that slot's name, not `navigation-toggle`.
    const trigger = event
      .composedPath()
      .find((candidate): candidate is HTMLElement => this.customToggles.includes(candidate as HTMLElement));
    if (trigger && !this.isUnavailableCustomToggle(trigger)) {
      this.rememberTriggerAndToggle(trigger);
    }
  };

  private readonly onPageClick = (event: MouseEvent): void => {
    let trigger: HTMLElement | undefined;
    // Only the part of the path inside this Page counts: a control beyond the host, or one owned by
    // a nested Page between the control and this host, belongs to another shell.
    for (const candidate of event.composedPath()) {
      if (candidate === this) break;
      if ((candidate as Partial<Node> | null)?.nodeType !== 1) continue;
      const element = candidate as HTMLElement;
      // A custom navigation-toggle may also carry data-toggle-nav. Its dedicated slot listener has
      // already toggled once, so the delegated compatibility path must not toggle it back.
      if (element.getAttribute('slot') === 'navigation-toggle' || this.customToggles.includes(element)) return;
      if (!trigger) {
        if (element.hasAttribute('data-toggle-nav')) trigger = element;
      } else if (element.localName === this.localName) {
        return;
      }
    }
    if (trigger && !this.isUnavailableCustomToggle(trigger)) this.rememberTriggerAndToggle(trigger);
  };

  private readonly onBackdropClick = (event: MouseEvent): void => {
    if (event.target === event.currentTarget)
      this.overlayHandle?.dismissBackdrop();
  };

  private readonly onSkipClick = (event: MouseEvent): void => {
    event.preventDefault();
    this.mainElement?.focus();
    // `auto` would defer to a page-level `scroll-behavior: smooth`, animating under reduced motion.
    this.mainElement?.scrollIntoView({ block: 'start', behavior: motionScrollBehavior(this, 'auto') });
  };

  /** Emits the cancelable lr-nav-toggle-request proposal
   *  before touching navOpen; a defaultPrevented request leaves it unchanged. Shared by every
   *  mutation path -- showNavigation(), hideNavigation(), toggleNavigation(), and the built-in
   *  drawer dismissals that call them. */
  private requestNavOpen(next: boolean): void {
    if (this.requestingNavOpen || this.navOpen === next) return;
    const parent = this.parentNode;
    const document = this.ownerDocument;
    const connected = this.isConnected;
    this.requestingNavOpen = true;
    try {
      requestThenCommit({
        requestDetail: { open: next },
        emitRequest: (proposal, init: { cancelable: true }) => this.emit('lr-nav-toggle-request', proposal, init),
        guard: this.navOpenGuard,
        commit: () => {
          if (this.isConnected !== connected || this.parentNode !== parent || this.ownerDocument !== document) return;
          this.navOpen = next;
          this.emit('lr-nav-open-change', { open: next });
        },
      });
    } finally {
      this.requestingNavOpen = false;
    }
  }

  /** Open mobile navigation. Desktop navigation is already visible, but the state is retained so
   * an open drawer can move through desktop and back without replacing its content. */
  showNavigation(): void {
    this.requestNavOpen(true);
  }

  /** Close mobile navigation. */
  hideNavigation(): void {
    this.requestNavOpen(false);
  }

  /** Toggle mobile navigation. */
  toggleNavigation(): void {
    this.requestNavOpen(!this.navOpen);
  }

  /** Number of vertically visible CSS pixels for `element`, clamped to the current viewport. A
   *  deliberate owner-realm safety divergence from Web Awesome 3.15's `wa-page` equivalent: this
   *  always returns a finite `number` -- `0` for a `null` element, invalid geometry, no
   *  intersection, or an element in a detached document with no viewport -- where `wa-page`
   *  returns `null` for a `null` argument and measures detached-document geometry against the
   *  ambient page viewport. Code migrating from `wa-page` should treat this always-finite result
   *  as canonical. */
  visiblePixelsInViewport(element: HTMLElement | null): number {
    if (!element) return 0;
    const rect = element.getBoundingClientRect();
    if (!Number.isFinite(rect.top) || !Number.isFinite(rect.bottom)) return 0;
    const view = element.ownerDocument.defaultView;
    const candidateHeight =
      view?.innerHeight ?? element.ownerDocument.documentElement.clientHeight;
    if (!Number.isFinite(candidateHeight) || candidateHeight <= 0) return 0;
    const viewportHeight = finiteRange(candidateHeight, 0, 0);
    const visible =
      Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0);
    return finiteRange(visible, 0, 0, viewportHeight);
  }

  override render(): TemplateResult {
    const mobile = this.view === 'mobile';
    const overlayOpen = mobile && this.navOpen;
    const showToggle = mobile && (!this.disableNavigationToggle || this.slotPresence.has('navigation-toggle'));
    const hasHeader = this.slotPresence.has('header') || showToggle;
    // A landmark and a modal dialog need a name: a blank, whitespace-only or empty host label
    // falls back to the localized one.
    const navigationFallback = this.localize('navigation');
    const navigationLabel = resolveAccessibleName(this, navigationFallback) ?? navigationFallback;
    // An empty navigation subtree keeps its slots (so later content still assigns and signals
    // slotchange) but exposes no landmark, like the empty aside and footer.
    const hasNavigation = this.slotPresence.has('navigation') ||
      this.slotPresence.has('navigation-header') ||
      this.slotPresence.has('navigation-footer');
    return html`
      <div part="base page" @click=${this.onPageClick}>
        <a
          part="skip-to-content"
          href=${`#${this.fragmentTargetId || this.skipTargetId}`}
          aria-labelledby=${this.skipLabelId}
          @click=${this.onSkipClick}
        >
          <span id=${this.skipLabelId} aria-hidden="true" inert>
            <slot name="skip-to-content"
              >${this.localize('skipToContent')}</slot
            >
          </span>
        </a>

        <div part="banner"><slot name="banner"></slot></div>
        <header part="header" role=${hasHeader ? nothing : 'presentation'}>
          <slot name="header"></slot>
          <div class="navigation-toggle-container" ?hidden=${!showToggle}>
            <slot
              name="navigation-toggle"
              @click=${this.onToggleSlotClick}
              @slotchange=${this.syncCustomToggle}
            >
              <button
                part="navigation-toggle"
                type="button"
                aria-haspopup="dialog"
                aria-expanded=${this.navOpen ? 'true' : 'false'}
                aria-controls=${this.drawerId}
                aria-label=${this.localize('toggleNavigation')}
                @click=${this.onDefaultToggleClick}
              >
                <span part="navigation-toggle-icon" aria-hidden="true" inert>
                  <slot name="navigation-toggle-icon">${menuIcon()}</slot>
                </span>
              </button>
            </slot>
          </div>
        </header>
        <div part="subheader"><slot name="subheader"></slot></div>

        <div part="body">
          <div part="menu"><slot name="menu"></slot></div>
          ${this.nativeModal.render(html`<div part="dialog-wrapper" ?hidden=${live(mobile && !this.navOpen && this.navWrapperHidden)} @click=${this.onBackdropClick}>
            <div
              id=${this.drawerId}
              part="drawer"
              role=${overlayOpen && !this.nativeModal.requested ? 'dialog' : nothing}
              aria-modal=${overlayOpen && !this.nativeModal.requested ? 'true' : nothing}
              aria-label=${overlayOpen && !this.nativeModal.requested ? navigationLabel : nothing}
              aria-hidden=${mobile && !this.navOpen ? 'true' : nothing}
              tabindex=${overlayOpen ? '-1' : nothing}
              ?inert=${mobile && !this.navOpen}
            >
              <nav
                id=${this.navigationId}
                part="navigation navigation-desktop"
                role=${hasNavigation ? nothing : 'presentation'}
                aria-label=${hasNavigation ? navigationLabel : nothing}
              >
                <div part="navigation-header">
                  <slot name="navigation-header"></slot>
                </div>
                <slot name="navigation"></slot>
                <div part="navigation-footer">
                  <slot name="navigation-footer"></slot>
                </div>
              </nav>
              ${this.nativeModal.renderHelperSlot()}
            </div>
          </div>`, { label: navigationLabel })}

          <main id=${this.mainId} part="main" tabindex="-1">
            <div part="main-header"><slot name="main-header"></slot></div>
            <div part="main-content"><slot></slot></div>
            <div part="main-footer"><slot name="main-footer"></slot></div>
          </main>
          <aside part="aside" ?hidden=${!this.slotPresence.has('aside')}><slot name="aside"></slot></aside>
        </div>

        <footer part="footer" ?hidden=${!this.slotPresence.has('footer')}><slot name="footer"></slot></footer>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-page': LyraPage;
  }
}
