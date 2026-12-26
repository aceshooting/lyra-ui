import { captureFocusContinuity } from '../../../internal/active-element.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { isRovingTargetAvailable, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import { AllocationObserverController, OwnedMutationObserver, OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { DocumentPointerListener, listenUntilPointerEnd } from '../../../internal/document-pointer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { resolveCssLength } from '../../../internal/css-length.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { isComposedFocusAvailable } from '../../../internal/focus-navigation.js';
import { menuIcon } from '../../../internal/icons.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { deepActiveElementIn as deepActiveElement } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { finiteDuration, finiteRange } from '../../../internal/numbers.js';
import { collectFocusableElements } from '../../../internal/focus-navigation.js';
import { tag } from '../../../internal/prefix.js';
import {
  bindNavigationMenuItem,
  navigationMenuItemController,
  nestedOverlayOwnsEscape,
  releaseNavigationMenuItem,
  type NavigationMenuCloseOptions,
  type NavigationMenuItemController,
  type NavigationMenuLayout,
  type NavigationMenuMorph,
  type NavigationMenuOwnerContext,
  type NavigationMenuToggleSource,
} from '../../../internal/navigation-menu-owner.js';
import { styles } from './navigation-menu.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_menuLabel, LYRA_DEFAULT_navigation } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** What a floating panel is positioned against: the whole item row, or its own trigger. */
export type LyraNavigationMenuPanelAnchor = 'menu' | 'item';

/** Item presentation in the optional intermediate row of an automatically collapsing menu. */
export type LyraNavigationMenuAutoCompact = 'icons' | 'labels';

/** Order in which actions and navigation items compact when both presentations are enabled. */
export type LyraNavigationMenuAutoCompactActions = 'before-items' | 'after-items';

interface AutoRowStage {
  readonly items: LyraNavigationMenuAutoCompact | undefined;
  readonly actions: boolean;
  readonly width: number;
}

interface AutoRowSizes {
  readonly stages: readonly AutoRowStage[];
  readonly margin: number;
}

/** How an `expanded` change began. */
export type LyraNavigationMenuExpandedChangeSource = 'user' | 'programmatic';

/** Payload emitted with `lr-toggle` after a change to `expanded` renders. */
export interface LyraNavigationMenuExpandedChangeDetail {
  expanded: boolean;
  source: LyraNavigationMenuExpandedChangeSource;
}

export interface LyraNavigationMenuEventMap {
  'lr-toggle-request': CustomEvent<LyraNavigationMenuExpandedChangeDetail>;
  'lr-toggle': CustomEvent<LyraNavigationMenuExpandedChangeDetail>;
}

const PANEL_ANCHOR = literalSetConverter<LyraNavigationMenuPanelAnchor>(['menu', 'item'], 'menu');

const DEFAULT_SHOW_DELAY = 200;
const DEFAULT_HIDE_DELAY = 150;
const DEFAULT_SKIP_DELAY = 300;
const DEFAULT_DISTANCE = 6;

/** In-panel arrow keys belong to these controls; fields and composite widgets keep their own. */
const PANEL_KEY_ORIGIN = 'a[href], button, [role="link"], [role="button"]';

const IGNORED_CHILDREN = new Set(['template', 'script', 'style']);

interface IndicatorBox {
  readonly start: number;
  readonly size: number;
  readonly top: number;
  readonly visible: boolean;
}

function isAnchorWithHref(value: EventTarget): boolean {
  return isElementNode(value) && value.localName === 'a' && value.hasAttribute('href');
}

/**
 * An element's inline sizes in its own layout px, the unit a `ResizeObserver` reports: computed
 * sizes stay clear of ancestor `zoom` and transforms, which scale client rectangles by factors the
 * element's own offset sizes do not reliably divide out. Falls back to the rectangle when the
 * computed size is not a used length.
 */
function layoutInlineBox(el: HTMLElement, view: Window): { content: number; border: number } | undefined {
  const style = view.getComputedStyle(el);
  const px = (value: string): number => Number.parseFloat(value) || 0;
  const edges =
    px(style.paddingInlineStart) + px(style.paddingInlineEnd) + px(style.borderInlineStartWidth) + px(style.borderInlineEndWidth);
  const size = Number.parseFloat(style.inlineSize);
  if (Number.isFinite(size)) {
    return style.boxSizing === 'border-box' ? { content: size - edges, border: size } : { content: size, border: size + edges };
  }
  const width = el.getBoundingClientRect().width / layoutScale(el).x;
  return Number.isFinite(width) ? { content: width - edges, border: width } : undefined;
}

/**
 * `<lr-navigation-menu>` — a site-header navigation bar following the WAI-ARIA disclosure
 * navigation pattern: a `nav` landmark holding a list of `<lr-navigation-menu-item>` links and
 * disclosure buttons whose flyout panels share one region below the bar. It never uses menu
 * roles; application menus belong to `lr-menu`.
 *
 * Panels open on hover (after `show-delay`), on click, and on Enter or Space; only one is open at
 * a time, and moving the pointer to another trigger switches immediately while the shared panel
 * region resizes to the new content. A click pins a hover-opened panel. Arrow keys move between
 * top-level items (swapped under right-to-left text), ArrowDown enters an open panel, Escape
 * closes it, and a press outside, focus leaving the item, or activating a link closes it too.
 *
 * With `mobile-breakpoint` set, the menu collapses when its own allocated inline size is at or
 * below that length: a "Menu" toggle then shows and hides the list as an in-flow column, and each
 * panel opens in place below its trigger. The same nodes serve both layouts. Unset, the menu never
 * collapses and its row wraps instead.
 *
 * `mobile-breakpoint="auto"` collapses instead when the items no longer fit on one row in the
 * menu's content box: the menu measures the natural width of its items, actions and gaps as the
 * bar layout draws it, without the `collapsed` custom state (styles keyed on
 * `:state(collapsed)`, such as icons shown only in the folded list, never hold the menu collapsed),
 * in the layout pixels of its content box, so an ancestor CSS `zoom` or transform
 * never shifts the threshold, and re-evaluates on resize, web-font loads, item, label or slot
 * changes, and any change to an item's natural size, even while the collapsed list is hidden. To
 * avoid flapping at the threshold it collapses as soon as the row overflows but expands only once
 * the available size reaches the natural size plus `--lr-navigation-menu-auto-collapse-margin`.
 * While a collapsed panel is open the last measured size is kept.
 *
 * The host defaults to `flex: 1 1 0%`, so a flex-row header allocates the menu the remaining space
 * rather than its content size; a content-sized collapsed menu could otherwise never measure wide
 * enough to leave the collapsed layout. Give it `flex: none` in a column flex parent, and a
 * definite inline size in shrink-to-fit contexts (an auto grid track, inline-flex, floats,
 * absolute positioning).
 *
 * Put persistent header controls in the named actions slot. Every default-slot child belongs
 * to the navigation list. Several menus on one page need distinct `aria-label` values.
 *
 * Animations resolve through `navigation-menu.show`, `navigation-menu.hide`,
 * `navigation-menu.enter-from-start` and `navigation-menu.enter-from-end` in the public animation
 * registry, with this element as the registry host for every owned item.
 *
 * @customElement lr-navigation-menu
 * @slot - `<lr-navigation-menu-item>` children.
 * @slot actions - Persistent header controls beside the item list and collapsed toggle. Each control
 *   retains its native semantics and its author-supplied accessible name.
 * @slot toggle-icon - Replaces the hamburger glyph of the collapsed-layout toggle. The wrapper is
 *   inert and `aria-hidden`.
 * @event lr-toggle-request - Cancelable user proposal to change the collapsed-layout list's expanded state.
 * A listener handling only this disclosure can filter on `event.target === event.currentTarget`.
 * @event lr-toggle - Accepted list state change with `detail: { expanded, source }`; item toggles
 *   remain their own composed child events, distinguishable by `event.target`.
 * @csspart base - The `nav` landmark.
 * @csspart list - The `role="list"` row, or column while collapsed.
 * @csspart list-compact - The list while the compact row is active.
 * @csspart actions - The row containing slotted header actions.
 * @csspart toggle - The collapsed-layout toggle button, rendered only while collapsed.
 * @csspart toggle-icon - The toggle glyph wrapper.
 * @csspart toggle-label - The toggle's visible text.
 * @csspart indicator - Decorative track under the open trigger, rendered only with `indicator`
 *   in the bar layout.
 * @csspart indicator-arrow - The notch inside the indicator.
 * @cssprop [--lr-navigation-menu-toggle-bg=transparent] - Resting background of `[part="toggle"]`.
 * @cssprop [--lr-navigation-menu-toggle-color=var(--lr-color-text)] - Resting text colour of `[part="toggle"]`.
 * @cssprop [--lr-navigation-menu-toggle-border=0] - Border shorthand of `[part="toggle"]`.
 * @cssprop [--lr-navigation-menu-toggle-radius=var(--lr-radius)] - Corner radius of `[part="toggle"]`.
 * @cssprop [--lr-navigation-menu-toggle-padding-block=0] - Block padding of `[part="toggle"]`.
 * @cssprop [--lr-navigation-menu-toggle-padding-inline=var(--lr-space-m)] - Inline padding of `[part="toggle"]`.
 * @cssprop [--lr-navigation-menu-toggle-font-size=inherit] - Font size of `[part="toggle"]`.
 * @cssprop [--lr-navigation-menu-toggle-font-weight=var(--lr-font-weight-medium)] - Font weight of `[part="toggle"]`.
 * @cssprop [--lr-navigation-menu-toggle-hover-bg=var(--lr-color-brand-quiet)] - Background of the
 *   hovered collapsed-layout toggle.
 * @cssprop [--lr-navigation-menu-toggle-hover-color=var(--lr-color-brand)] - Text colour of the
 *   hovered collapsed-layout toggle.
 * @cssprop [--lr-navigation-menu-toggle-active-bg=color-mix(in oklab,var(--lr-navigation-menu-toggle-hover-bg,var(--lr-color-brand-quiet)),var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 *   Background of the pressed collapsed-layout toggle.
 * @cssprop [--lr-navigation-menu-collapsed-gap=var(--lr-navigation-menu-gap,var(--lr-space-xs))] - Gap between items in the collapsed layout.
 * @cssprop [--lr-navigation-menu-collapsed-justify=space-between] - Main-axis alignment (`justify-content`) of `[part="base"]` in the collapsed layout (positioning the toggle and optional `actions` slot).
 * @cssprop [--lr-navigation-menu-collapsed-actions-inline-size=auto] - Logical inline size of `[part="actions"]` in the collapsed layout (for example `100%` to wrap actions onto a full-width row).
 * @cssprop [--lr-navigation-menu-collapsed-padding=0] - Padding of the collapsed `[part~="list"]`.
 * @cssprop [--lr-navigation-menu-collapsed-bg=transparent] - Background of the collapsed `[part~="list"]`.
 * @cssprop [--lr-navigation-menu-collapsed-border=none] - Border shorthand of the collapsed `[part~="list"]`.
 * @cssprop [--lr-navigation-menu-collapsed-radius=0] - Corner radius of the collapsed `[part~="list"]`.
 * @cssprop [--lr-navigation-menu-gap=var(--lr-space-xs)] - Gap between items, in both layouts.
 * @cssprop [--lr-navigation-menu-auto-collapse-margin=var(--lr-space-m)] - With
 *   `mobile-breakpoint="auto"`, the extra inline size beyond the one-row natural size required
 *   before a collapsed menu expands again. Negative values behave like `0`.
 * @cssprop [--lr-navigation-menu-toggle-active-color=var(--lr-color-text)] - Text colour of the
 *   collapsed-layout toggle while it is pressed.
 * @cssprop [--lr-navigation-menu-indicator-size=var(--lr-size-0-375rem)] - Block size of the
 *   indicator.
 * @cssprop [--lr-navigation-menu-indicator-color=var(--lr-overlay-border,var(--lr-color-border-subtle))] -
 *   Colour of the indicator notch, matching the panel edge by default.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override read by the items
 *   when their panels are positioned.
 * @cssstate compact - Present while the intermediate compact row is active.
 * @cssstate actions-compact - Present while the compact presentation of slotted actions is active.
 * @cssstate collapsed - Present while the collapsed layout is active.
 * @status stable
 * @since 21.0.0
 */
export class LyraNavigationMenu extends LyraElement<LyraNavigationMenuEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    menuLabel: LYRA_DEFAULT_menuLabel,
    navigation: LYRA_DEFAULT_navigation,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part~="base"]'),
  );

  /** Accessible name of the `nav` landmark, mapped to the host `aria-label` attribute. Attribute
   * presence wins, so `aria-label=""` leaves the landmark deliberately unnamed; with no value the
   * landmark is named from `label`, then the localized "Navigation". */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Accessible name of the `nav` landmark when no host `aria-label` is set. A blank or
   * whitespace-only string is treated as unset and uses the localized "Navigation". */
  @property() label?: string;

  /** Allocation breakpoint: the menu collapses while its content-box inline size is at or below
   * this length. Accepts a bare number or a `px`, `rem` or `em` length, or `auto` to collapse
   * whenever the items no longer fit on one row (with hysteresis; see the class description).
   * Unset or unresolvable means the menu never collapses. */
  @property({ attribute: 'mobile-breakpoint' }) mobileBreakpoint?: string;

  /** Under an automatic breakpoint, try this compact presentation before collapsing. Unset skips this stage. */
  @property({ attribute: 'auto-compact' }) autoCompact?: LyraNavigationMenuAutoCompact;

  /** With an automatic breakpoint, measure a compact actions presentation before or after item
   * compaction. Style action content with :state(actions-compact). Unset keeps full actions. */
  @property({ attribute: 'auto-compact-actions' }) autoCompactActions?: LyraNavigationMenuAutoCompactActions;


  private _expanded = false;
  private readonly expansionWriteGuard = new VetoWriteGuard();
  private expansionNotificationSequence = 0;

  /**
   * Whether the item list shows in the collapsed layout. Kept while the bar layout is active and
   * applied at the next collapse; reset to `false` when the menu leaves the collapsed layout.
   * @default false
   */
  @property({ type: Boolean, reflect: true })
  get expanded(): boolean {
    return this._expanded;
  }
  set expanded(next: boolean) {
    markVetoGuardWrite(this.expansionWriteGuard);
    this.setExpanded(Boolean(next), this.hasUpdated ? 'programmatic' : null);
  }

  /** Shows a decorative indicator under the trigger whose panel is open. */
  @property({ type: Boolean, reflect: true }) indicator = false;

  private _panelAnchor: LyraNavigationMenuPanelAnchor = 'menu';

  /**
   * What a floating panel is positioned against: `menu` aligns every panel with the start edge of
   * the item row, so switching panels resizes one shared region in place; `item` aligns each panel
   * with its own trigger. Unsupported values normalize to `menu`.
   * @default 'menu'
   */
  @property({ attribute: 'panel-anchor', reflect: true, converter: PANEL_ANCHOR })
  get panelAnchor(): LyraNavigationMenuPanelAnchor {
    return this._panelAnchor;
  }
  set panelAnchor(next: LyraNavigationMenuPanelAnchor) {
    const normalized = PANEL_ANCHOR.normalizeReflected(this, 'panel-anchor', next);
    if (normalized === this._panelAnchor) return;
    const old = this._panelAnchor;
    this._panelAnchor = normalized;
    this.requestUpdate('panelAnchor', old);
  }

  /** Delay (ms) before a hovered trigger opens its panel. Non-finite values use the default;
   * negative values behave like `0`, which opens in the same turn. */
  @property({ attribute: 'show-delay', converter: blankNumberConverter(DEFAULT_SHOW_DELAY) }) showDelay = DEFAULT_SHOW_DELAY;

  /** Delay (ms) before a hover-opened panel closes once the pointer leaves the item. */
  @property({ attribute: 'hide-delay', converter: blankNumberConverter(DEFAULT_HIDE_DELAY) }) hideDelay = DEFAULT_HIDE_DELAY;

  /** Hover grace window (ms): a hover that arrives this soon after a panel closed opens
   * immediately. `0` disables it. */
  @property({ attribute: 'skip-delay', converter: blankNumberConverter(DEFAULT_SKIP_DELAY) }) skipDelay = DEFAULT_SKIP_DELAY;

  /** Gap (px) between the anchor and a floating panel. Negative values clamp to `0`. */
  @property({ converter: blankNumberConverter(DEFAULT_DISTANCE) }) distance = DEFAULT_DISTANCE;

  /**
   * Shows the open floating panel in the browser top layer wherever the native Popover API exists,
   * so it paints above every page layer whatever the stacking contexts around it. Use it inside a
   * fixed or sticky header, toolbar or rail with its own `z-index` that a sibling surface stacked
   * higher would otherwise cover: such an ancestor is only a stacking context, not a containing
   * block, so the automatic top-layer escape never applies, and no `z-index` on the panel can lift
   * it out of that ancestor's context. While set, the panel is placed with the `fixed` strategy
   * whatever `--lr-positioning-strategy` resolves to; no DOM node moves, so anchoring, RTL
   * placement, focus, Escape and the show/hide transition are unchanged. It stays promoted through
   * its hide transition and leaves the top layer once it settles closed. Stacking contexts are
   * deliberately not detected automatically. Without native Popover API support the panel keeps
   * its ordinary `z-index` stacking. Same contract as `<lr-popover>`'s `top-layer`. Changes apply
   * live while open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;

  @state() private compactMode?: LyraNavigationMenuAutoCompact;
  // Slot assignment becomes available after hydration. Leave server-rendered actions visible.
  @state() private hasActions?: boolean;
  private compactActions = false;
  @state() private collapsedLayout = false;
  @state() private indicatorBox?: IndicatorBox;

  /** Whether the collapsed layout is active. Mirrored to the `collapsed` custom state. */
  get collapsed(): boolean {
    return this.collapsedLayout;
  }

  private readonly menuInternals = attachInternalsSafely(this);
  private readonly ownedRoles = new WeakSet<HTMLElement>();
  private readonly context: NavigationMenuOwnerContext = {
    owner: this,
    layout: () => this.layout,
    compact: () => this.compactMode,
    anchor: (item) =>
      this._panelAnchor === 'item' ? (this.controllerFor(item)?.base() ?? null) : this.listElement,
    distance: () => finiteRange(this.distance, DEFAULT_DISTANCE, 0),
    topLayer: () => this.topLayer,
    activate: (item) => this.activateItem(item),
    willOpen: (item) => this.itemWillOpen(item),
    changed: (item, open, source) => this.itemChanged(item, open, source),
    escape: (item) => this.itemEscape(item),
  };
  private items: HTMLElement[] = [];
  private openItem?: HTMLElement;
  private panelEntryGeneration = 0;
  private readonly showTimer = new OwnedTimeout(this);
  private readonly hideTimer = new OwnedTimeout(this);
  /** The item a pending show or hide timer belongs to. */
  private showItem?: HTMLElement;
  private hideItem?: HTMLElement;
  private lastCloseAt = Number.NEGATIVE_INFINITY;
  private pressActive = false;
  private pressOpenItem?: HTMLElement;
  private releasePress?: () => void;
  private readonly pressTimer = new OwnedTimeout(this);
  private readonly outsidePress = new DocumentPointerListener(this, event => this.onDocumentPointerDown(event));
  private readonly indicatorObserver = new OwnedResizeObserver(this, () => this.queueIndicatorMeasure());
  private observedIndicatorTargets = new Set<Element>();
  private lastInlineSize?: number;
  private readonly allocationFrame = new OwnedFrame(this);
  private pendingFocus?: 'toggle' | 'first-base';
  private indicatorQueued = false;
  private lastDirection?: 'ltr' | 'rtl';
  private lastMeasurementLocale?: string;
  /** Last measured one-row natural inline size and expand margin for `mobile-breakpoint="auto"`. */
  private autoRow?: AutoRowSizes;
  private measuringAutoRow = false;
  private readonly autoItemObserver = new OwnedResizeObserver(this, () => this.queueAutoAllocation());
  private readonly autoContentObserver = new OwnedMutationObserver(this, () => {
    if (this.compactMode === 'icons') this.refreshItemPresentation();
    this.queueAutoAllocation();
  });
  private autoFonts?: FontFaceSet;

  constructor() {
    super();
    new AllocationObserverController(this, {
      onInlineSize: width => {
        this.lastInlineSize = this.ownerDocument.defaultView?.ResizeObserver ? width : this.measureContentInlineSize();
        this.allocationFrame.schedule(() => this.applyAllocation(this.lastInlineSize));
        this.queueIndicatorMeasure();
      },
    });
  }

  private get layout(): NavigationMenuLayout {
    return this.collapsedLayout ? 'stacked' : 'bar';
  }

  private get listElement(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part~="list"]') ?? null;
  }

  private get toggleElement(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part~="toggle"]') ?? null;
  }

  private controllerFor(item: HTMLElement | undefined): NavigationMenuItemController | undefined {
    return item ? navigationMenuItemController(item) : undefined;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('pointerover', this.onPointerOver);
    this.addEventListener('pointerout', this.onPointerOut);
    this.addEventListener('pointerdown', this.onPointerDownCapture, true);
    this.addEventListener('click', this.onClickCapture, true);
    this.addEventListener('keydown', this.onKeyDown);
    this.addEventListener('focusout', this.onFocusOut);
    if (!this.ownerDocument.defaultView?.ResizeObserver) this.applyAllocation(this.measureContentInlineSize());
    this.observeIndicatorTargets();
    if (this.hasUpdated) {
      this.updateBrowserDerivedState(() => this.bindItems());
    }
  }

  private get autoMode(): boolean {
    const value: unknown = this.mobileBreakpoint;
    return typeof value === 'string' && value.trim().toLowerCase() === 'auto';
  }

  private readonly onFontsLoaded = (): void => this.queueAutoAllocation();

  /** Observes what can change the one-row natural size while `mobile-breakpoint="auto"` is set. */
  private syncAutoObservation(): void {
    if (!this.autoMode || !this.isConnected) {
      this.stopAutoObservation();
      return;
    }
    this.autoItemObserver.clear();
    for (const item of this.items) this.autoItemObserver.observe(item);
    const actions = this.actionsElement;
    if (this.hasActions && actions) this.autoItemObserver.observe(actions);
    if (!this.autoContentObserver.active) {
      this.autoContentObserver.observe(this, { childList: true, characterData: true, subtree: true,
        attributeFilter: ['slot', 'lang', 'dir', 'aria-label', 'aria-hidden', 'alt', 'name', 'class', 'style', 'hidden'] });
    }
    const fonts = this.ownerDocument.fonts as FontFaceSet | undefined;
    if (fonts !== this.autoFonts) {
      this.autoFonts?.removeEventListener('loadingdone', this.onFontsLoaded);
      this.autoFonts = fonts;
      fonts?.addEventListener('loadingdone', this.onFontsLoaded);
    }
  }

  private stopAutoObservation(): void {
    this.autoItemObserver.clear();
    this.autoContentObserver.clear();
    this.autoFonts?.removeEventListener('loadingdone', this.onFontsLoaded);
    this.autoFonts = undefined;
  }

  private queueAutoAllocation(): void {
    if (!this.autoMode) return;
    this.allocationFrame.schedule(() => this.applyAllocation(this.lastInlineSize ?? this.measureContentInlineSize()));
  }

  override disconnectedCallback(): void {
    this.removeEventListener('pointerover', this.onPointerOver);
    this.removeEventListener('pointerout', this.onPointerOut);
    this.removeEventListener('pointerdown', this.onPointerDownCapture, true);
    this.removeEventListener('click', this.onClickCapture, true);
    this.removeEventListener('keydown', this.onKeyDown);
    this.removeEventListener('focusout', this.onFocusOut);
    this.indicatorObserver.clear();
    this.stopAutoObservation();
    this.allocationFrame.cancel();
    this.observedIndicatorTargets.clear();
    this.stopLightDismiss();
    this.cancelShow();
    this.cancelHide();
    this.clearPress();
    for (const item of this.items) this.releaseItem(item);
    this.items = [];
    // A focus repair or notification queued before the detach belongs to the old placement.
    this.pendingFocus = undefined;
    // Measurements describe the old allocation; a reconnect measures its new one afresh.
    this.lastInlineSize = undefined;
    this.autoRow = undefined;
    this.expansionNotificationSequence++;
    super.disconnectedCallback();
  }

  /**
   * Closes the open panel and collapses an expanded list, as after a single-page route change.
   * Focus moves only when the close would hide the focused element: to that item's trigger, or to
   * the toggle when the collapsed list hides. A router's own later focus call still wins.
   */
  close(): void {
    this.cancelShow();
    this.cancelHide();
    const listHides = this.collapsedLayout && this._expanded;
    this.closeOpenItem(
      'programmatic',
      listHides ? { focusTarget: this.toggleElement } : {},
    );
    this.setExpanded(false, 'programmatic');
  }

  /** Expands the collapsed-layout list. In the bar layout this preserves the controlled expanded state. */
  show(): void {
    this.setExpanded(true, 'programmatic');
  }

  /** Alias of `close()` for the common overlay control vocabulary. */
  hide(): void {
    this.close();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Binding writes item and menu state; do it outside the update that just completed.
    queueMicrotask(() => {
      if (!this.isConnected) return;
      this.updateBrowserDerivedState(() => this.bindItems());
    });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if ((changed.has('mobileBreakpoint') || changed.has('autoCompact') || changed.has('autoCompactActions')) && this.hasUpdated) {
      this.applyAllocation(this.measureContentInlineSize());
    }
  }

  private lastAutoMode = false;

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const pending = this.pendingFocus;
    this.pendingFocus = undefined;
    if (pending === 'toggle') this.toggleElement?.focus({ preventScroll: true });
    else if (pending === 'first-base') this.firstNavigableBase()?.focus({ preventScroll: true });

    if (this.autoMode !== this.lastAutoMode) {
      this.lastAutoMode = this.autoMode;
      if (!this.lastAutoMode) this.autoRow = undefined;
      this.syncAutoObservation();
      this.queueAutoAllocation();
    }

    if (this.autoMode && this.lastMeasurementLocale !== this.effectiveLocale) {
      this.lastMeasurementLocale = this.effectiveLocale;
      this.queueAutoAllocation();
    }
    let directionChanged = false;
    if (this.openItem !== undefined || this.indicator) {
      const direction = this.effectiveDirection;
      directionChanged = this.lastDirection !== undefined && direction !== this.lastDirection;
      this.lastDirection = direction;
    }
    if (
      changed.has('distance') ||
      changed.has('topLayer') ||
      changed.has('panelAnchor') ||
      changed.has('compactMode') ||
      directionChanged
    ) {
      this.controllerFor(this.openItem)?.reposition();
    }
    if (
      changed.has('indicator') ||
      changed.has('panelAnchor') ||
      changed.has('collapsedLayout') ||
      changed.has('compactMode') ||
      directionChanged
    ) {
      this.observeIndicatorTargets();
      this.queueIndicatorMeasure();
    }
  }

  private bindItems(): void {
    if (!this.isConnected) return;
    const slot = this.renderRoot?.querySelector<HTMLSlotElement>('[part~="list"] > slot');
    const assigned = slot
      ? slot.assignedElements()
      : [...this.children].filter((child) => !child.hasAttribute('slot'));
    this.hasActions = !!this.actionsElement?.querySelector('slot')?.assignedElements({ flatten: true }).length;
    const itemTag = tag('navigation-menu-item');
    const next: HTMLElement[] = [];
    for (const child of assigned) {
      if (child.localName === itemTag) {
        next.push(child as HTMLElement);
      } else if (!IGNORED_CHILDREN.has(child.localName)) {
        devWarnOnce(
          'lr-navigation-menu:non-item-child',
          `<${tag('navigation-menu')}> received <${child.localName}> in its default slot, which ` +
            `renders inside its list without a list item role. Only <${itemTag}> children belong ` +
            'there; use the actions slot for persistent header controls.',
        );
      }
    }
    const kept = new Set(next);
    for (const previous of this.items) if (!kept.has(previous)) this.releaseItem(previous);
    for (const item of next) {
      bindNavigationMenuItem(item, this.context);
      if (!item.hasAttribute('role')) {
        item.setAttribute('role', 'listitem');
        this.ownedRoles.add(item);
      }
    }
    this.items = next;
    // One open item: the one already tracked, or else the first in DOM order. The others close
    // silently -- reconciling markup or a reconnect is not a user transition.
    // A hover-opened item drops its open state silently on detach, so a reattached one can come
    // back closed while still tracked; a stale reference would swallow its next hover open.
    if (this.openItem && (!kept.has(this.openItem) || !this.controllerFor(this.openItem)?.isOpen())) {
      this.openItem = undefined;
    }
    for (const item of next) {
      const controller = this.controllerFor(item);
      if (!controller?.isOpen()) continue;
      if (!this.openItem) this.openItem = item;
      else if (this.openItem !== item) controller.close(null, { repairFocus: false, instant: true });
    }
    if (this.openItem && this.layout === 'bar') this.startLightDismiss();
    else this.stopLightDismiss();
    this.observeIndicatorTargets();
    this.queueIndicatorMeasure();
    if (this.autoMode) {
      this.syncAutoObservation();
      this.queueAutoAllocation();
    }
  }

  private releaseItem(item: HTMLElement): void {
    releaseNavigationMenuItem(item, this);
    if (this.ownedRoles.has(item)) {
      if (item.getAttribute('role') === 'listitem') item.removeAttribute('role');
      this.ownedRoles.delete(item);
    }
    if (this.showItem === item) this.cancelShow();
    if (this.hideItem === item) this.cancelHide();
    if (this.openItem === item) {
      this.openItem = undefined;
      this.stopLightDismiss();
    }
  }

  private readonly onSlotChange = (): void => {
    this.updateBrowserDerivedState(() => this.bindItems());
  };

  private now(): number {
    return this.ownerDocument.defaultView?.performance.now() ?? Date.now();
  }

  private isNavigable(item: HTMLElement): boolean {
    if (!isRovingTargetAvailable(item)) return false;
    const base = this.controllerFor(item)?.base();
    return base !== null && base !== undefined && isComposedFocusAvailable(base);
  }

  private firstNavigableBase(): HTMLElement | null {
    const item = this.items.find((candidate) => this.isNavigable(candidate));
    return this.controllerFor(item)?.base() ?? null;
  }

  private itemContaining(target: EventTarget | undefined): HTMLElement | undefined {
    if (!isElementNode(target)) return undefined;
    return this.items.find((item) => composedContains(item, target));
  }

  /** Focus inside the item's panel -- never on its own trigger, where a click or focus return
   * routinely leaves it. */
  private focusWithinPanel(item: HTMLElement): boolean {
    const active = deepActiveElement(this.ownerDocument);
    if (!active || !composedContains(item, active)) return false;
    const base = this.controllerFor(item)?.base();
    return !(base && composedContains(base, active));
  }

  private closeOpenItem(
    source: NavigationMenuToggleSource | null,
    options: NavigationMenuCloseOptions = {},
  ): void {
    this.controllerFor(this.openItem)?.close(source, options);
  }

  private activateItem(item: HTMLElement): void {
    const controller = this.controllerFor(item);
    if (!controller) return;
    this.cancelShow();
    this.cancelHide();
    if (controller.isTrigger()) {
      if (!controller.isOpen()) {
        controller.open('pinned', 'user');
      } else if (this.layout === 'bar' && controller.mode() === 'hover') {
        controller.pin();
      } else {
        controller.close('user');
      }
      return;
    }
    this.closeOpenItem('user');
    if (this.layout === 'stacked') this.setExpanded(false, 'user');
  }

  private itemWillOpen(item: HTMLElement): NavigationMenuMorph | undefined {
    if (this.showItem !== item) this.cancelShow();
    const current = this.openItem;
    if (!current || current === item) return undefined;
    const currentController = this.controllerFor(current);
    let morph: NavigationMenuMorph | undefined;
    if (
      this.layout === 'bar' &&
      this._panelAnchor === 'menu' &&
      !prefersReducedMotion(this)
    ) {
      const panel = currentController?.panel();
      const view = this.ownerDocument.defaultView;
      // Computed sizes are the panel's own CSS pixels, which the morph writes back as inline
      // sizes; client rectangles would carry an ancestor zoom into them a second time.
      const style = panel && !panel.hidden && view ? view.getComputedStyle(panel) : undefined;
      const from = style
        ? { width: Number.parseFloat(style.inlineSize), height: Number.parseFloat(style.blockSize) }
        : undefined;
      if (from && from.width > 0 && from.height > 0) {
        morph = {
          from,
          direction: this.items.indexOf(item) > this.items.indexOf(current) ? 'end' : 'start',
        };
      }
    }
    currentController?.close('peer', {
      instant: true,
      focusTarget: this.controllerFor(item)?.base() ?? null,
    });
    return morph;
  }

  private itemChanged(item: HTMLElement, open: boolean, source: NavigationMenuToggleSource | null): void {
    this.panelEntryGeneration++;
    if (open) {
      this.openItem = item;
      if (this.hideItem === item) this.cancelHide();
      if (this.layout === 'bar') this.startLightDismiss();
    } else if (this.openItem === item) {
      this.openItem = undefined;
      if (this.layout === 'bar' && source !== 'peer') this.lastCloseAt = this.now();
      if (this.hideItem === item) this.cancelHide();
      this.stopLightDismiss();
    }
    this.observeIndicatorTargets();
    this.queueIndicatorMeasure();
  }

  private itemEscape(item: HTMLElement): void {
    this.cancelShow();
    this.cancelHide();
    const within = composedContains(item, deepActiveElement(this.ownerDocument));
    this.controllerFor(item)?.close('user', { repairFocus: false, restoreFocus: within });
  }

  // Hover ------------------------------------------------------------------------------------

  private readonly onPointerOver = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse' || this.layout !== 'bar') return;
    const target = event.composedPath()[0];
    const item = this.itemContaining(target);
    const controller = this.controllerFor(item);
    if (!item || !controller || !isElementNode(target)) return;
    if (this.openItem === item) {
      // Back within the open item: its trigger, panel, slotted content or hover bridge.
      if (this.hideItem === item) this.cancelHide();
      return;
    }
    const base = controller.base();
    if (!base || !composedContains(base, target)) return;
    if (controller.isTrigger()) this.hoverTrigger(item);
    else this.hoverNonTrigger();
  };

  private readonly onPointerOut = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse' || this.layout !== 'bar') return;
    const item = this.itemContaining(event.composedPath()[0]);
    if (!item) return;
    const next = event.relatedTarget;
    if (isElementNode(next) && composedContains(item, next)) return;
    if (this.showItem === item) this.cancelShow();
    this.requestHoverClose(item);
  };

  private hoverTrigger(item: HTMLElement): void {
    this.cancelHide();
    const open = this.openItem;
    if (open && open !== item) {
      // Switching would hide the element the user is working in; only a click or key switches.
      if (this.focusWithinPanel(open)) return;
      this.cancelShow();
      this.controllerFor(item)?.open('hover', 'user');
      return;
    }
    if (this.showItem === item) return;
    const skip = finiteDuration(this.skipDelay, DEFAULT_SKIP_DELAY);
    // A negative elapsed time is a close recorded on another clock (a different window's
    // performance timeline); it never counts as recent.
    const sinceClose = this.now() - this.lastCloseAt;
    if (skip > 0 && sinceClose >= 0 && sinceClose <= skip) {
      this.cancelShow();
      this.controllerFor(item)?.open('hover', 'user');
      return;
    }
    this.scheduleShow(item);
  }

  private hoverNonTrigger(): void {
    this.cancelShow();
    const open = this.openItem;
    if (open) this.requestHoverClose(open);
  }

  private requestHoverClose(item: HTMLElement): void {
    if (this.openItem !== item) return;
    if (this.controllerFor(item)?.mode() !== 'hover' || this.focusWithinPanel(item)) return;
    this.scheduleHide(item);
  }

  private scheduleShow(item: HTMLElement): void {
    this.cancelShow();
    const delay = finiteDuration(this.showDelay, DEFAULT_SHOW_DELAY);
    const view = this.ownerDocument.defaultView;
    const commit = (): void => {
      if (this.layout !== 'bar' || !this.items.includes(item)) return;
      const open = this.openItem;
      if (open && open !== item && this.focusWithinPanel(open)) return;
      this.controllerFor(item)?.open('hover', 'user');
    };
    if (!view || delay <= 0) {
      commit();
      return;
    }
    this.showTimer.schedule(delay, () => {
      this.showItem = undefined;
      commit();
    });
    if (this.showTimer.pending) this.showItem = item;
  }

  private scheduleHide(item: HTMLElement): void {
    this.cancelHide();
    const delay = finiteDuration(this.hideDelay, DEFAULT_HIDE_DELAY);
    const view = this.ownerDocument.defaultView;
    const commit = (): void => {
      if (this.openItem !== item) return;
      const controller = this.controllerFor(item);
      if (controller?.mode() !== 'hover' || this.focusWithinPanel(item)) return;
      controller.close('user');
    };
    if (!view || delay <= 0) {
      commit();
      return;
    }
    this.hideTimer.schedule(delay, () => {
      this.hideItem = undefined;
      commit();
    });
    if (this.hideTimer.pending) this.hideItem = item;
  }

  private cancelShow(): void {
    this.showTimer.cancel();
    this.showItem = undefined;
  }

  private cancelHide(): void {
    this.hideTimer.cancel();
    this.hideItem = undefined;
  }

  // Dismissal --------------------------------------------------------------------------------

  private startLightDismiss(): void {
    if (this.isConnected) this.outsidePress.bind();
  }

  private stopLightDismiss(): void {
    this.outsidePress.unbind();
  }

  private readonly onDocumentPointerDown = (event: PointerEvent): void => {
    const open = this.openItem;
    const controller = this.controllerFor(open);
    if (!open || !controller || this.layout !== 'bar' || !controller.isTopmost()) return;
    const path = event.composedPath();
    if (path.includes(open)) return;
    // A press on another trigger is the first half of a switch; its click performs it.
    for (const item of this.items) {
      if (item === open) continue;
      const other = this.controllerFor(item);
      const base = other?.base();
      if (other?.isTrigger() && base && path.includes(base)) return;
    }
    this.cancelShow();
    this.cancelHide();
    controller.close('user', { repairFocus: false });
  };

  private readonly onPointerDownCapture = (event: PointerEvent): void => {
    if (event.button !== 0 || !event.isPrimary) return;
    this.pressTimer.cancel();
    this.pressActive = true;
    this.pressOpenItem = this.openItem;
    this.releasePress ??= listenUntilPointerEnd(this.ownerDocument, this.onPressEnd, { capture: true });
  };

  /** Re-evaluates one task after the release, once the click it produces has run any switch. */
  private readonly onPressEnd = (): void => {
    this.stopPressListeners();
    this.pressTimer.schedule(0, () => this.reevaluatePress());
    // No window to schedule on: nothing can re-evaluate the press, so drop it.
    if (!this.pressTimer.pending) this.clearPress();
  };

  private reevaluatePress(): void {
    const pressed = this.pressOpenItem;
    this.pressActive = false;
    this.pressOpenItem = undefined;
    if (!pressed || pressed !== this.openItem || this.layout !== 'bar') return;
    const controller = this.controllerFor(pressed);
    if (!controller?.isOpen()) return;
    const doc = this.ownerDocument;
    const active = deepActiveElement(doc);
    if (!active || active === doc.body || active === doc.documentElement) return;
    if (composedContains(pressed, active)) return;
    controller.close('user', { repairFocus: false });
  }

  private stopPressListeners(): void {
    this.releasePress?.();
    this.releasePress = undefined;
  }

  private clearPress(): void {
    this.stopPressListeners();
    this.pressTimer.cancel();
    this.pressActive = false;
    this.pressOpenItem = undefined;
  }

  private readonly onFocusOut = (event: FocusEvent): void => {
    const open = this.openItem;
    if (!open || this.layout !== 'bar') return;
    const target = event.composedPath()[0];
    if (!isElementNode(target) || !composedContains(open, target)) return;
    const next = event.relatedTarget;
    if (!isElementNode(next) || composedContains(open, next)) return;
    if (this.pressActive) return;
    this.cancelShow();
    this.cancelHide();
    this.controllerFor(open)?.close('user', { repairFocus: false });
  };

  /** A plain primary click on a panel link or a link item closes the open panel, even when a
   * router prevents the navigation. Capture phase, so a router that stops propagation cannot
   * hide the activation. */
  private readonly onClickCapture = (event: MouseEvent): void => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const path = event.composedPath();
    const activated = this.items.some((item) => {
      const controller = this.controllerFor(item);
      if (!controller) return false;
      const base = controller.base();
      if (controller.isLink() && base && path.includes(base)) return true;
      const panel = controller.panel();
      if (!panel) return false;
      const panelIndex = path.indexOf(panel);
      if (panelIndex === -1) return false;
      return path.slice(0, panelIndex).some(isAnchorWithHref);
    });
    if (!activated) return;
    this.cancelShow();
    this.cancelHide();
    // Request the collapse first: an accepted one moves focus to the toggle and closes the open
    // panel itself, while a vetoed one keeps the list, so the panel closes onto its own trigger.
    if (this.layout === 'stacked' && this._expanded) this.setExpanded(false, 'user');
    this.closeOpenItem('user');
  };

  // Keyboard ---------------------------------------------------------------------------------

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreNavigationKey(event)) {
      return;
    }
    if (this.layout === 'stacked') {
      const actions = this.actionsElement;
      if (actions && event.composedPath().includes(actions)) return;
      if (event.key === 'Escape') this.handleStackedEscape(event);
      return;
    }
    const origin = event.composedPath()[0];
    if (!isElementNode(origin)) return;
    const topLevel = this.items.find((item) => this.controllerFor(item)?.base() === origin);
    if (topLevel) {
      this.handleBaseKey(event, topLevel);
      return;
    }
    const controller = this.controllerFor(this.openItem);
    const panel = controller?.panel();
    // An overlay open inside the panel (popover, dropdown, dialog) owns its own arrow keys.
    if (
      panel && controller && composedContains(panel, origin) &&
      controller.isTopmost() && !nestedOverlayOwnsEscape(panel)
    ) this.handlePanelKey(event, panel, origin);
  };

  private handleBaseKey(event: KeyboardEvent, item: HTMLElement): void {
    const rtl = this.effectiveDirection === 'rtl';
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowLeft': {
        event.preventDefault();
        const forward = (event.key === 'ArrowRight') !== rtl;
        this.focusSibling(item, forward ? 1 : -1);
        return;
      }
      case 'Home':
      case 'End': {
        event.preventDefault();
        const navigable = this.items.filter((candidate) => this.isNavigable(candidate));
        const target = event.key === 'Home' ? navigable[0] : navigable.at(-1);
        this.controllerFor(target)?.base()?.focus();
        return;
      }
      case 'ArrowDown': {
        const controller = this.controllerFor(item);
        if (!controller?.isTrigger() || !controller.isOpen()) return;
        event.preventDefault();
        void this.enterPanel(controller);
        return;
      }
    }
  }

  private focusSibling(item: HTMLElement, step: 1 | -1): void {
    const navigable = this.items.filter((candidate) => this.isNavigable(candidate));
    const index = navigable.indexOf(item);
    if (index === -1) return;
    this.controllerFor(navigable[index + step])?.base()?.focus();
  }

  private async enterPanel(controller: NavigationMenuItemController): Promise<void> {
    const retainsFocus = captureFocusContinuity(this);
    const generation = ++this.panelEntryGeneration;
    if (!await controller.placementReady() || generation !== this.panelEntryGeneration ||
      !controller.isOpen() || !retainsFocus()) return;
    const panel = controller.panel();
    if (!panel) return;
    collectFocusableElements(panel)[0]?.focus();
  }

  private handlePanelKey(event: KeyboardEvent, panel: HTMLElement, origin: Element): void {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    if (!origin.matches(PANEL_KEY_ORIGIN)) return;
    const focusable = collectFocusableElements(panel);
    const index = focusable.findIndex((candidate) => candidate === origin);
    // A control outside the sequential order (tabindex="-1", or one the walk did not collect) has
    // no place to step from; leave the key to it.
    if (index === -1) return;
    event.preventDefault();
    let target: HTMLElement | undefined;
    if (event.key === 'Home') target = focusable[0];
    else if (event.key === 'End') target = focusable.at(-1);
    else if (event.key === 'ArrowDown') target = focusable[index + 1];
    else if (index > 0) target = focusable[index - 1];
    target?.focus();
  }

  private handleStackedEscape(event: KeyboardEvent): void {
    // Any overlay open inside the list (popover, dropdown, dialog, tooltip) takes this Escape through the overlay stack.
    if (nestedOverlayOwnsEscape(this)) return;
    const open = this.openItem;
    const active = deepActiveElement(this.ownerDocument);
    if (open && active && composedContains(open, active)) {
      event.preventDefault();
      const controller = this.controllerFor(open);
      const base = controller?.base();
      controller?.close('user');
      base?.focus();
      return;
    }
    if (!this._expanded) return;
    event.preventDefault();
    this.setExpanded(false, 'user');
    // A vetoed collapse keeps the list, and focus with it.
    if (!this._expanded) this.toggleElement?.focus();
  }

  // Collapse ---------------------------------------------------------------------------------

  private requestingExpansion = false;
  private setExpanded(
    next: boolean,
    source: LyraNavigationMenuExpandedChangeSource | null,
  ): void {
    if (next === this._expanded) return;
    if (source === 'user') {
      if (this.requestingExpansion) return;
      const previous = this._expanded;
      this.requestingExpansion = true;
      try {
        let accepted = false;
        requestThenCommit({
          requestDetail: { expanded: next, source },
          emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-toggle-request', detail, init),
          guard: this.expansionWriteGuard,
          commit: () => { accepted = this._expanded === previous; },
        });
        if (!accepted) return;
      } finally {
        this.requestingExpansion = false;
      }
    }
    if (!next && this.collapsedLayout) {
      // The list is about to hide: move focus out of it first so it never falls to the body.
      const list = this.listElement;
      const active = deepActiveElement(this.ownerDocument);
      if (list && active && composedContains(list, active)) {
        this.toggleElement?.focus({ preventScroll: true });
      }
      this.closeOpenItem(source, { repairFocus: false });
    }
    const old = this._expanded;
    this._expanded = next;
    const notificationSequence = ++this.expansionNotificationSequence;
    this.requestUpdate('expanded', old);
    if (source !== null) {
      void this.updateComplete.then(() => {
        if (!this.isConnected || this._expanded !== next || this.expansionNotificationSequence !== notificationSequence) return;
        this.emit('lr-toggle', { expanded: next, source });
      });
    }
  }

  private readonly onToggleClick = (): void => {
    this.setExpanded(!this._expanded, 'user');
  };

  private measureContentInlineSize(): number | undefined {
    const view = this.ownerDocument.defaultView;
    if (!view || !this.isConnected) return this.lastInlineSize;
    const box = layoutInlineBox(this, view);
    return box ? Math.max(0, box.content) : undefined;
  }

  private applyAllocation(width: number | undefined): void {
    if (width === undefined || !Number.isFinite(width)) return;
    if (this.autoMode) {
      const row = this.measureAutoRow();
      if (!row) return;
      // Collapse as soon as the row overflows; expand only past the margin, so a size inside the
      // band keeps whichever layout is showing.
      const currentLevel = this.collapsedLayout ? Infinity : Number(!!this.compactMode) + Number(this.compactActions);
      const stage = row.stages.find(candidate => {
        const expanding = Number(!!candidate.items) + Number(candidate.actions) < currentLevel;
        return expanding ? width >= candidate.width + row.margin : candidate.width <= width + 0.5;
      });
      this.updateBrowserDerivedState(() => {
        this.setCompact(stage?.items);
        this.setActionsCompact(this.shouldCompactActions && (stage?.actions ?? true));
        this.setCollapsed(!stage);
      });
      return;
    }
    const breakpoint = resolveCssLength(this.mobileBreakpoint, { host: this });
    const next = breakpoint !== undefined && Number.isFinite(breakpoint) && width <= breakpoint;
    this.updateBrowserDerivedState(() => {
      this.setCompact(undefined);
      this.setActionsCompact(false);
      this.setCollapsed(next);
    });
  }

  /**
   * Measures the one-row natural inline size of the items in either layout: the list is laid out
   * for one synchronous read as an invisible, out-of-flow, unwrapped max-content row and restored
   * before anything paints. An open collapsed panel sits in flow and would widen that row, so the
   * last measurement is kept meanwhile.
   *
   * The row is measured as the bar layout would draw it: the `collapsed` custom state and the
   * items' stacked layout markers are lifted for the read, so styles shown only while collapsed
   * (icons in the folded list, say) never count against the expanded row. Both are restored in the
   * same task, before any observer or paint can see them. The state comes from `collapsedLayout`,
   * never read back from the state set: WebKit can collect the set's script wrapper, after which
   * `has()` answers `false` while `:state(collapsed)` still matches.
   */
  private measureAutoRow(): AutoRowSizes | undefined {
    const list = this.listElement;
    const view = this.ownerDocument.defaultView;
    if (!list || !view || !this.isConnected) return this.autoRow;
    if (this.collapsedLayout && this.openItem) return this.autoRow;
    if (this.measuringAutoRow) return this.autoRow;
    this.measuringAutoRow = true;
    const collapsedState = this.collapsedLayout;
    const stackedBases: HTMLElement[] = [];
    const stages: AutoRowStage[] = [];
    const actions = this.hasActions ? this.actionsElement : null;
    let margin: number;
    try {
      if (collapsedState) setCustomState(this.menuInternals, 'collapsed', false);
      for (const item of this.items) {
        const base = this.controllerFor(item)?.base();
        if (base?.getAttribute('data-layout') === 'stacked') {
          base.removeAttribute('data-layout');
          stackedBases.push(base);
        }
      }
      list.setAttribute('data-measure', '');
      actions?.setAttribute('data-measure', '');
      // The used column gap is never negative, though the inset that carries it here can be.
      const gap = actions ? Math.max(0, Number.parseFloat(view.getComputedStyle(actions).insetInlineStart) || 0) : 0;
      const measure = (items: LyraNavigationMenuAutoCompact | undefined, compactActions: boolean) => {
        if (this.requestedCompact || this.compactMode) this.measurePresentation(list, items);
        if (actions) setCustomState(this.menuInternals, 'actions-compact', compactActions);
        const itemWidth = layoutInlineBox(list, view)?.border;
        if (itemWidth !== undefined) {
          const actionsWidth = actions ? layoutInlineBox(actions, view)?.border ?? 0 : 0;
          stages.push({ items, actions: compactActions, width: itemWidth + actionsWidth + gap });
        }
      };
      const mode = this.requestedCompact;
      const compactActions = this.shouldCompactActions;
      measure(undefined, false);
      if (mode && compactActions) {
        if (this.autoCompactActions === 'before-items') measure(undefined, true);
        else measure(mode, false);
      }
      if (mode || compactActions) measure(mode, compactActions);
      margin = Number.parseFloat(view.getComputedStyle(list).marginInlineEnd);
    } finally {
      if (actions) {
        setCustomState(this.menuInternals, 'actions-compact', this.compactActions);
        actions.removeAttribute('data-measure');
      }
      if (this.requestedCompact || this.compactMode) this.measurePresentation(list, this.compactMode);
      list.removeAttribute('data-measure');
      for (const base of stackedBases) base.setAttribute('data-layout', 'stacked');
      if (collapsedState) setCustomState(this.menuInternals, 'collapsed', true);
      this.measuringAutoRow = false;
    }
    if (!stages.length) return this.autoRow;
    this.autoRow = { stages, margin: Number.isFinite(margin) ? Math.max(0, margin) : 0 };
    return this.autoRow;
  }

  private get actionsElement(): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part="actions"]') ?? null;
  }

  private get shouldCompactActions(): boolean {
    return !!this.hasActions && (this.autoCompactActions === 'before-items' || this.autoCompactActions === 'after-items');
  }

  private setActionsCompact(compact: boolean): void {
    if (compact === this.compactActions) return;
    this.compactActions = compact;
    setCustomState(this.menuInternals, 'actions-compact', compact);
  }

  private get requestedCompact(): LyraNavigationMenuAutoCompact | undefined {
    return this.autoCompact === 'icons' || this.autoCompact === 'labels' ? this.autoCompact : undefined;
  }

  private measurePresentation(list: HTMLElement, mode?: LyraNavigationMenuAutoCompact): void {
    setCustomState(this.menuInternals, 'compact', !!mode);
    list.part.toggle('list-compact', !!mode);
    for (const item of this.items) {
      const base = this.controllerFor(item)?.base();
      if (mode) base?.setAttribute('data-compact', mode);
      else base?.removeAttribute('data-compact');
    }
  }

  private setCompact(mode?: LyraNavigationMenuAutoCompact): void {
    if (this.compactMode === mode) return;
    this.compactMode = mode;
    setCustomState(this.menuInternals, 'compact', !!mode);
    this.refreshItemPresentation();
  }

  private refreshItemPresentation(): void {
    for (const item of this.items) {
      (item as HTMLElement & { requestUpdate?: () => void }).requestUpdate?.();
    }
  }

  private setCollapsed(next: boolean): void {
    if (next === this.collapsedLayout) return;
    this.cancelShow();
    this.cancelHide();
    const active = deepActiveElement(this.ownerDocument);
    const open = this.openItem;
    if (next) {
      const list = this.listElement;
      const listHides = !this._expanded;
      const focusInList = Boolean(active && list && composedContains(list, active));
      this.controllerFor(open)?.close('programmatic', { instant: true, repairFocus: !listHides });
      if (listHides && focusInList) this.pendingFocus = 'toggle';
      this.stopLightDismiss();
    } else {
      const toggle = this.toggleElement;
      const onToggle = Boolean(active && toggle && composedContains(toggle, active));
      this.controllerFor(open)?.close('programmatic', { instant: true });
      if (onToggle) this.pendingFocus = 'first-base';
    }
    this.collapsedLayout = next;
    setCustomState(this.menuInternals, 'collapsed', next);
    this.refreshItemPresentation();
    if (!next && this._expanded) this.setExpanded(false, 'programmatic');
  }

  // Indicator --------------------------------------------------------------------------------

  private observeIndicatorTargets(): void {
    const observer = this.indicatorObserver;
    const wanted = new Set<Element>();
    if (this.indicator) {
      const list = this.listElement;
      if (list) wanted.add(list);
      // A sibling can move the open trigger while the list and trigger keep their sizes.
      // Observe every assigned item's box so the cached indicator offset follows that move.
      for (const item of this.items) wanted.add(item);
    }
    for (const target of this.observedIndicatorTargets) {
      if (!wanted.has(target)) observer.unobserve(target);
    }
    for (const target of wanted) {
      if (!this.observedIndicatorTargets.has(target)) observer.observe(target);
    }
    this.observedIndicatorTargets = wanted;
  }

  private queueIndicatorMeasure(): void {
    if (this.indicatorQueued || !this.indicator) return;
    this.indicatorQueued = true;
    queueMicrotask(() => {
      const open = this.openItem as (HTMLElement & { updateComplete?: Promise<unknown> }) | undefined;
      // A rejected update must not leave the queue flag set, or the indicator never measures again.
      const measure = (): void => {
        this.indicatorQueued = false;
        this.measureIndicator();
      };
      void Promise.all([this.updateComplete, open?.updateComplete]).then(measure, measure);
    });
  }

  private measureIndicator(): void {
    if (!this.indicator || this.collapsedLayout || !this.isConnected) return;
    const nav = this.renderRoot.querySelector<HTMLElement>('[part~="base"]');
    const base = this.controllerFor(this.openItem)?.base();
    const previous = this.indicatorBox;
    if (!nav || !base) {
      if (previous?.visible) this.indicatorBox = { ...previous, visible: false };
      return;
    }
    const navRect = nav.getBoundingClientRect();
    const trigger = base.getBoundingClientRect();
    const list = this.listElement;
    const rtl = this.effectiveDirection === 'rtl';
    const bottom =
      this._panelAnchor === 'menu' && list ? list.getBoundingClientRect().bottom : trigger.bottom;
    const scale = layoutScale(nav);
    const next: IndicatorBox = {
      start: (rtl ? navRect.right - trigger.right : trigger.left - navRect.left) / scale.x,
      size: trigger.width / scale.x,
      top: (bottom - navRect.top) / scale.y,
      visible: true,
    };
    if (
      previous &&
      previous.visible === next.visible &&
      Math.abs(previous.start - next.start) < 0.5 &&
      Math.abs(previous.size - next.size) < 0.5 &&
      Math.abs(previous.top - next.top) < 0.5
    ) {
      return;
    }
    this.indicatorBox = next;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    // The close time was read from the previous window's clock, and measurements describe the
    // previous document's layout.
    this.lastCloseAt = Number.NEGATIVE_INFINITY;
    this.lastInlineSize = undefined;
    this.autoRow = undefined;
  }

  override render(): TemplateResult {
    const hostLabel = hostAriaLabel(this);
    const label =
      (hostLabel === '' || (hostLabel === null && this.accessibleLabel === '')) ? '' : resolveAccessibleName(this, this.label, this.localize('navigation'));
    const collapsed = this.collapsedLayout;
    const box = this.indicatorBox;
    return html`<nav part="base" data-lr-glass-surface aria-label=${label} ?data-actions=${this.hasActions} ?data-collapsed=${collapsed}>
      ${collapsed
        ? html`<button
            type="button"
            part="toggle"
            aria-expanded=${this._expanded ? 'true' : 'false'}
            aria-controls="items"
            @click=${this.onToggleClick}
          >
            <span part="toggle-icon" aria-hidden="true" inert
              ><slot name="toggle-icon">${menuIcon()}</slot></span
            ><span part="toggle-label">${this.localize('menuLabel')}</span>
          </button>`
        : nothing}
      <div
        part=${this.compactMode ? 'list list-compact' : 'list'}
        role="list"
        id="items"
        data-layout=${collapsed ? 'stacked' : 'bar'}
        ?data-auto=${this.autoMode}
        ?hidden=${collapsed && !this._expanded}
      ><slot @slotchange=${this.onSlotChange}></slot></div>
      <div part="actions" ?hidden=${this.hasActions === false}><slot name="actions" @slotchange=${this.onSlotChange}></slot></div>
      ${this.indicator && !collapsed
        ? html`<div
            part="indicator"
            aria-hidden="true"
            ?data-visible=${box?.visible === true}
            style=${styleMap({
              '--_lr-navigation-menu-indicator-start': box ? `${box.start}px` : undefined,
              '--_lr-navigation-menu-indicator-size': box ? `${box.size}px` : undefined,
              '--_lr-navigation-menu-indicator-top': box ? `${box.top}px` : undefined,
            })}
          ><div part="indicator-arrow"></div></div>`
        : nothing}
    </nav>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-navigation-menu': LyraNavigationMenu;
  }
}
