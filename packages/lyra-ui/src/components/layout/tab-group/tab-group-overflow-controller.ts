import type { PropertyValues, ReactiveControllerHost } from 'lit';
import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml, literal, unsafeStatic } from 'lit/static-html.js';
import { repeat } from 'lit/directives/repeat.js';
import type { mountTabOverflowMenu } from './tab-group-overflow-menu.js';
import type { TabDef } from './tab-group-projection.js';
import { loadLazyChildren } from '../../../internal/lazy-children.js';
import { resolveCssLength } from '../../../internal/css-length.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';
import { OwnerAnimationFrameWaiter } from '../../../internal/owner-animation-frame.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { capturePointer, releasePointer } from '../../../internal/pointer-capture.js';
import {
  isRepeatedActivationKey,
  resolveListMove,
  shouldIgnoreNavigationKey,
} from '../../../internal/list-navigation.js';
import { isHostLayoutRendered } from '../../../internal/accessibility-exposure.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { chevronIcon, menuIcon } from '../../../internal/icons.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { tag } from '../../../internal/prefix.js';
import {
  observeScrollOverflow,
  scrollEdgePosition,
  type ScrollOverflowController,
} from '../../../internal/scroll-overflow.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  type ComposedFocusRepairSnapshot,
} from '../../../internal/focus-navigation.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';

const drawerTag = unsafeStatic(tag('drawer'));

/** How much of the visible tab row one press of a scroll control travels. Short of a full viewport
 *  on purpose: a whole-width jump leaves nothing on screen that was there before it, so there is no
 *  landmark to tell you which way you moved. The leftover fifth is that landmark, and it matches
 *  `lr-scroller`'s own control step. */
const SCROLL_STEP_RATIO = 0.8;

const RELATIVE_BREAKPOINT_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(rem|em|vw|vh)$/i;

const NOOP_CONTROLLER_METHOD = (): void => {};

const tabGroupOverflowFrames = new WeakMap<Window, Set<() => void>>();
function scheduleTabGroupOverflowFrame(host: HTMLElement, task: () => void): (() => void) | undefined {
  const view = host.ownerDocument.defaultView;
  if (!view) return undefined;
  let tasks = tabGroupOverflowFrames.get(view);
  if (!tasks) {
    tasks = new Set();
    tabGroupOverflowFrames.set(view, tasks);
    view.requestAnimationFrame(() => {
      const pending = tabGroupOverflowFrames.get(view)!;
      tabGroupOverflowFrames.delete(view);
      for (const run of pending) run();
    });
  }
  tasks.add(task);
  return () => {
    tabGroupOverflowFrames.get(view)?.delete(task);
  };
}

const TAB_OVERFLOW_GEOMETRY_PROPS: ReadonlySet<PropertyKey> = new Set([
  'tabs',
  'overflow',
  'placement',
  'mobileBreakpoint',
  'noPanels',
  'withoutScrollControls',
  'noScrollControls',
  'fixedScrollControls',
  'active',
]);

export interface TabGroupOverflowHost extends HTMLElement, ReactiveControllerHost {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly active: string;
  readonly label?: string;
  readonly overflow: string;
  readonly placement: string;
  readonly mobileBreakpoint: string;
  readonly noPanels: boolean;
  readonly withoutScrollControls: boolean;
  readonly noScrollControls: boolean;
  readonly fixedScrollControls: boolean;
  readonly strings?: Partial<LyraLocaleStrings>;
}

export interface TabGroupOverflowDeps {
  readonly baseId: string;
  readonly tabs: () => TabDef[];
  readonly isVertical: () => boolean;
  readonly effectiveDirection: () => 'ltr' | 'rtl';
  readonly projectionPending: () => boolean;
  readonly rovingTab: () => string;
  readonly isNavigable: (tab: TabDef) => boolean;
  readonly tabButton: (slotName: string) => HTMLElement | undefined;
  readonly panelId: (slotName: string) => string;
  readonly focusTabButton: (slotName: string, options?: FocusOptions) => boolean;
  readonly onControlClick: (event: MouseEvent, tab: TabDef, inMenu: boolean) => void;
  readonly scheduleAfterUpdate: (fn: () => void, key: string) => void;
  readonly localize: (key: keyof LyraLocaleStrings) => string;
}

/**
 * Owns horizontal overflow presentation for `<lr-tab-group>`: the `overflow="menu"` More popup
 * and tab width partitioning, the `overflow="drawer"` responsive drawer (including relative-unit
 * `rem`/`em`/`vw`/`vh` breakpoint tracking), and scroll controls / active-tab reveal.
 */
export class TabGroupOverflowController {
  private readonly host: TabGroupOverflowHost;
  private readonly deps: TabGroupOverflowDeps;
  private _collapsedTabs: ReadonlySet<string> = new Set();
  private drawerFocusRepair: ComposedFocusRepairSnapshot | null = null;
  private _drawerRegistration?: Promise<boolean>;
  private _drawerMode = false;
  private _drawerExpanded = false;
  private _menuOpen = false;
  private _moreFocused = false;
  private overflowMeasureFrame?: OwnerAnimationFrameWaiter;
  private overflowMeasurePending = false;
  private menuSession?: ReturnType<typeof mountTabOverflowMenu>;
  menuRuntime?: Promise<typeof import('./tab-group-overflow-menu.js')>;
  private _pendingMenu?: DocumentPointerListener;
  /** A tab still to scroll into view once it has rendered and the scroll controls have settled. */
  private pendingReveal: string | null = null;
  /** Reveal passes spent on the current pending reveal; bounds a layout that never settles. */
  private revealPasses = 0;
  private _scrollStartAvailable = false;
  private _scrollEndAvailable = false;
  private breakpointMetric?: HTMLSpanElement;
  private resizeView?: Window & typeof globalThis;
  /** Shares its single `ResizeObserver` instance with the tab-scroll-edge bookkeeping below via
   *  `onResize`/`observeExtra` -- a separate second observer on the very same `[part~="tablist"]`
   *  element would double the observer count anything stubbing `ResizeObserver` globally sees, and
   *  need its own independent owner-realm rebind on adoption instead of reusing this one's. Driven
   *  via a manual proxy host so empty groups and irrelevant updates never force synchronous layouts. */
  private readonly scrollOverflow: ScrollOverflowController;
  private scrollOverflowActive = false;
  private cancelScheduledSync?: () => void;
  private menuRemeasurePending = false;
  /** The collapsed set changed since the strip's overflow state was last measured. */
  private stripContentChanged = false;

  constructor(host: TabGroupOverflowHost, deps: TabGroupOverflowDeps) {
    this.host = host;
    this.deps = deps;
    const overflowHost: ReactiveControllerHost = {
      addController: NOOP_CONTROLLER_METHOD,
      removeController: NOOP_CONTROLLER_METHOD,
      requestUpdate: NOOP_CONTROLLER_METHOD,
      updateComplete: Promise.resolve(true),
    };
    this.scrollOverflow = observeScrollOverflow(
      overflowHost,
      () => this.host.renderRoot.querySelector('[part~="tablist"]'),
      () => this.measureTabScrollEdges(true),
      (measure) => {
        if (this.hasVisibleTabs()) this.queueOverflowMeasurement(measure);
      },
    );
  }

  private hasVisibleTabs(): boolean {
    return this.deps.tabs().some((tab) => !tab.hidden);
  }

  private detachScrollOverflow(): void {
    this.cancelScheduledSync?.();
    this.cancelScheduledSync = undefined;
    if (this.scrollOverflowActive) {
      this.scrollOverflow.hostDisconnected();
      this.scrollOverflowActive = false;
    }
  }

  get collapsedTabs(): ReadonlySet<string> {
    return this._collapsedTabs;
  }

  get drawerMode(): boolean {
    return this._drawerMode;
  }

  get drawerExpanded(): boolean {
    return this._drawerExpanded;
  }

  get menuOpen(): boolean {
    return this._menuOpen;
  }

  get moreFocused(): boolean {
    return this._moreFocused;
  }

  set moreFocused(value: boolean) {
    if (this._moreFocused === value) return;
    this._moreFocused = value;
    this.host.requestUpdate();
  }

  get pendingMenu(): DocumentPointerListener | undefined {
    return this._pendingMenu;
  }

  get drawerRegistration(): Promise<boolean> | undefined {
    return this._drawerRegistration;
  }

  get scrollStartAvailable(): boolean {
    return this._scrollStartAvailable;
  }

  get scrollEndAvailable(): boolean {
    return this._scrollEndAvailable;
  }

  get menuMode(): boolean {
    return this.host.overflow === 'menu' && !this.deps.isVertical();
  }

  isCollapsed(name: string): boolean {
    return this.menuMode && this._collapsedTabs.has(name);
  }

  moreButton(): HTMLButtonElement | null {
    return this.host.renderRoot.querySelector('[part="overflow-trigger"]');
  }

  menuPanel(): HTMLElement | null {
    return this.host.renderRoot.querySelector('[part="overflow-menu"]');
  }

  onConnected(): void {
    this.scrollOverflow.syncObserver();
    this.scrollOverflowActive = true;
    if (this.hasVisibleTabs()) this.scheduleOverflowSync();
  }

  onDisconnected(): void {
    this.detachScrollOverflow();
    this.overflowMeasureFrame?.cancel();
    this.closeOverflow(false);
    this._drawerExpanded = false;
    this._moreFocused = false;
    this._drawerRegistration = undefined;
    this.clearRelativeBreakpointObservation();
  }

  onAdopted(): void {
    this.detachScrollOverflow();
    this.overflowMeasureFrame?.cancel();
    this.closeOverflow(false);
    this.clearRelativeBreakpointObservation();
    if (this.host.isConnected) {
      this.scrollOverflow.syncObserver();
      this.scrollOverflowActive = true;
      if (this.hasVisibleTabs()) this.scheduleOverflowSync();
    }
  }

  private readonly flushScheduledSync = (): void => {
    this.cancelScheduledSync = undefined;
    if (!this.host.isConnected || !this.hasVisibleTabs()) return;
    this.syncOverflowNow();
  };

  private scheduleOverflowSync(): void {
    this.cancelScheduledSync?.();
    this.cancelScheduledSync = scheduleTabGroupOverflowFrame(this.host, this.flushScheduledSync);
  }

  private syncOverflowNow(): void {
    // At once, not in the shared layout pass: the attribute this writes shows or hides the scroll
    // controls, and the reveal that follows needs the width they leave.
    this.scrollOverflow.syncObserver();
    this.scrollOverflow.measure();
    this.scrollOverflowActive = true;
    // Observe visible and measurement-only buttons with the tablist's existing observer.
    // Their border boxes also catch padding changes when the label and tablist stay the same size.
    this.scrollOverflow.observeExtra(
      this.host.renderRoot.querySelectorAll('[part="tab"], [part="overflow-trigger"]'),
      'border-box',
    );
    if (this.host.overflow === 'drawer') {
      this.scrollOverflow.observeExtra([this.host]);
    }
    this.syncRelativeBreakpointObservation();
    this.measureTabScrollEdges(true);
  }

  onUpdated(changed: PropertyValues): void {
    // A load abandoned by leaving drawer mode no longer gates updateComplete.
    this._drawerRegistration = this._drawerMode
      ? loadLazyChildren('tab-group', this.host.renderRoot)
      : undefined;
    if (this.drawerFocusRepair) {
      const repair = this.drawerFocusRepair;
      this.drawerFocusRepair = null;
      // The drawer trigger stays hidden until the drawer module defines it; the strip it leaves in
      // the page then still holds the roving tab.
      applyComposedFocusRepair(repair, () => [
        this._drawerMode ? this.moreButton() : null,
        this.deps.tabButton(this.deps.rovingTab()),
      ]);
    }
    this.scrollOverflow.syncObserver();
    this.scrollOverflowActive = true;
    if (!this.hasVisibleTabs()) {
      this.cancelScheduledSync?.();
      this.cancelScheduledSync = undefined;
      this.clearRelativeBreakpointObservation();
      if (this._drawerMode) {
        this._drawerMode = false;
        this._drawerExpanded = false;
        this.host.requestUpdate();
      }
      if (this._collapsedTabs.size) this.setCollapsedTabs(new Set());
      if (this._scrollStartAvailable || this._scrollEndAvailable) {
        this.setTabScrollEdges(false, false, this.host.renderRoot.querySelector<HTMLElement>('[part~="tablist"]'));
      }
      if (this._menuOpen) this.closeOverflow(false);
      return;
    }
    const geometryRelevant =
      !this.scrollOverflowActive ||
      [...changed.keys()].some((key) => TAB_OVERFLOW_GEOMETRY_PROPS.has(key));
    const stripContentChanged = this.stripContentChanged;
    this.stripContentChanged = false;
    if (this.pendingReveal || this.menuRemeasurePending) {
      const remeasuringMenu = this.menuRemeasurePending;
      this.menuRemeasurePending = false;
      this.cancelScheduledSync?.();
      this.cancelScheduledSync = undefined;
      // The scroll controls this render laid out, before the measurement below can change them.
      const renderedControls = [this._scrollStartAvailable, this._scrollEndAvailable] as const;
      this.syncOverflowNow();
      if (!remeasuringMenu || this.pendingReveal) this.flushPendingReveal(renderedControls);
    } else if (geometryRelevant) {
      this.scheduleOverflowSync();
    } else if (stripContentChanged) {
      // Folding or restoring tabs changes the strip's content width but not its own box, so no
      // ResizeObserver callback would refresh the overflow state measured before this render.
      this.scrollOverflow.measure();
    }
    if (this._menuOpen && (!this.menuMode || !this._collapsedTabs.size)) {
      this.closeOverflow(false);
    }
  }

  requestReveal(slotName: string): void {
    this.pendingReveal = slotName;
    this.revealPasses = 0;
  }

  /** Reveals the pending tab once its button exists. A scroll control that the measurement or the
   *  reveal shows or hides changes the strip's width on the next render, so the reveal stays
   *  pending until the controls match the ones `renderedControls` laid out, for at most four
   *  passes. */
  flushPendingReveal(renderedControls: readonly [boolean, boolean]): void {
    const slotName = this.pendingReveal;
    if (!slotName || this.deps.projectionPending() || !this.deps.tabButton(slotName)) return;
    if (slotName !== this.host.active) {
      this.pendingReveal = null;
      return;
    }
    this.revealTab(slotName);
    this.measureScrollEdgeAvailability(
      this.host.renderRoot.querySelector<HTMLElement>('[part~="tablist"]'),
    );
    this.revealPasses += 1;
    const settled =
      renderedControls[0] === this._scrollStartAvailable &&
      renderedControls[1] === this._scrollEndAvailable;
    if (settled || this.revealPasses >= 4) this.pendingReveal = null;
  }

  /** Scrolls the tab strip, and only the strip, so the tab for `slotName` is fully in view. A tab
   *  folded into the overflow menu, or a strip that does not scroll, is left alone. The scroll is
   *  instant: a page-level smooth `scroll-behavior` must not leave the new tab half hidden. */
  revealTab(slotName: string): void {
    if (this.isCollapsed(slotName)) return;
    const list = this.host.renderRoot.querySelector<HTMLElement>('[part~="tablist"]');
    const button = this.deps.tabButton(slotName);
    if (!list || !button) return;
    const horizontal = list.scrollWidth > list.clientWidth;
    const vertical = list.scrollHeight > list.clientHeight;
    if (!horizontal && !vertical) return;
    const scale = layoutScale(list);
    const outer = list.getBoundingClientRect();
    const inner = button.getBoundingClientRect();
    const delta = (start: number, end: number, from: number, to: number): number =>
      from < start ? from - start : to > end ? Math.min(to - end, from - start) : 0;
    // Bounding-box deltas are physical, and so is scrollLeft's direction under RTL in every engine.
    // A tab wider than the strip shows its start, which is the right edge under RTL: mirror the axis.
    const left = !horizontal
      ? 0
      : (this.deps.effectiveDirection() === 'rtl'
          ? -delta(-outer.right, -outer.left, -inner.right, -inner.left)
          : delta(outer.left, outer.right, inner.left, inner.right)) / scale.x;
    const top = vertical ? delta(outer.top, outer.bottom, inner.top, inner.bottom) / scale.y : 0;
    if (left === 0 && top === 0) return;
    if (typeof list.scrollBy === 'function') list.scrollBy({ left, top, behavior: 'instant' });
    else {
      list.scrollLeft += left;
      list.scrollTop += top;
    }
  }

  readonly onMenuStripFocus = (event: FocusEvent): void => {
    this.moreFocused = event.composedPath().includes(this.moreButton()!);
  };

  /** Leaving the strip hands its tab stop back to the roving tab; opening More's menu does not. */
  readonly onMenuStripFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget as Node | null;
    if (next && ((event.currentTarget as Node).contains(next) || this.menuPanel()?.contains(next))) {
      return;
    }
    this.moreFocused = false;
  };

  async openOverflow(last = false): Promise<void> {
    if (this._menuOpen || this._pendingMenu || !this.menuMode || !this._collapsedTabs.size) return;
    const previousFocus = activeFocusFromHost(this.host);
    const previousShadowFocus = shadowFocusTarget(this.host);
    const focusMoved = () =>
      previousFocus !== activeFocusFromHost(this.host) ||
      previousShadowFocus !== shadowFocusTarget(this.host);
    // A first open can wait on the lazy menu chunk. Light-dismiss and invalidate that request
    // while it is pending, just as the registered overlay will once it owns the popup.
    const pending = (this._pendingMenu = new DocumentPointerListener(this.host, (event) => {
      if (!event.composedPath().includes(this.moreButton()!)) this.closeOverflow(false);
    }));
    pending.bind();
    const runtime = (this.menuRuntime ??= import('./tab-group-overflow-menu.js'));
    let mountMenu: typeof mountTabOverflowMenu;
    try {
      ({ mountTabOverflowMenu: mountMenu } = await runtime);
    } catch {
      if (this.menuRuntime === runtime) this.menuRuntime = undefined;
      if (this._pendingMenu === pending) this.closeOverflow(false);
      return;
    }
    if (this._pendingMenu !== pending) return;
    if (focusMoved() || !this.host.isConnected || !this.menuMode || !this._collapsedTabs.size) {
      this.closeOverflow(false);
      return;
    }
    this._menuOpen = true;
    this.host.requestUpdate();
    await this.host.updateComplete;
    const trigger = this.moreButton();
    const panel = this.menuPanel();
    if (this._pendingMenu !== pending) return;
    pending.unbind();
    this._pendingMenu = undefined;
    if (!this._menuOpen || !this.host.isConnected || !panel || !trigger) {
      if (this._menuOpen) this.closeOverflow(false);
      return;
    }
    const session = (this.menuSession = mountMenu(
      this.host,
      trigger,
      panel,
      this.host.placement === 'bottom',
      (restoreFocus) => this.closeOverflow(restoreFocus),
    ));
    const placed = await session.ready;
    if (this.menuSession !== session) return;
    if (!placed || focusMoved()) {
      this.closeOverflow(!focusMoved());
      return;
    }
    const items = panel.querySelectorAll<HTMLElement>(
      '[part="overflow-item"][aria-disabled="false"]',
    );
    const target = last
      ? items[items.length - 1]
      : (panel.querySelector<HTMLElement>(
          '[part="overflow-item"][aria-disabled="false"]:is([aria-checked="true"], [aria-current="page"])',
        ) ?? items[0]);
    (target ?? panel).focus();
  }

  closeOverflow(restoreFocus: boolean): void {
    this._pendingMenu?.unbind();
    this._pendingMenu = undefined;
    if (this._menuOpen) {
      this._menuOpen = false;
      this.host.requestUpdate();
    }
    this.menuSession?.close(restoreFocus);
    this.menuSession = undefined;
  }

  dismissDrawer(): void {
    const drawer = this.host.renderRoot.querySelector<HTMLElementTagNameMap['lr-drawer']>(
      '[part="overflow-drawer"]',
    );
    if (drawer?.open) void drawer.hide();
  }

  measureDrawerMode(): void {
    let compact = false;
    if (
      this.host.overflow === 'drawer' &&
      !this.deps.isVertical() &&
      this.deps.tabs().some((tab) => !tab.hidden)
    ) {
      const threshold = resolveCssLength(this.host.mobileBreakpoint, { host: this.host });
      const style = this.host.ownerDocument.defaultView?.getComputedStyle(this.host);
      if (threshold !== undefined && style) {
        // Hidden or zero-width allocations cannot resolve the breakpoint. Keep the current
        // presentation until a real measurement arrives.
        const inlineSize = Number.parseFloat(style.inlineSize);
        if (!isHostLayoutRendered(this.host) || !(inlineSize > 0)) return;
        const edges =
          style.boxSizing === 'border-box'
            ? [
                style.paddingInlineStart,
                style.paddingInlineEnd,
                style.borderInlineStartWidth,
                style.borderInlineEndWidth,
              ].reduce((sum, length) => sum + (Number.parseFloat(length) || 0), 0)
            : 0;
        compact = inlineSize - edges <= threshold;
      }
    }
    if (compact === this._drawerMode) return;
    const focused = shadowFocusTarget(this.host);
    const repair = focused?.closest<HTMLElement>(
      '[part="tab"], [part="overflow-trigger"], [part="overflow-drawer"]',
    );
    this._drawerMode = compact;
    this._drawerExpanded = false;
    this.drawerFocusRepair = repair ? captureComposedFocusRepair(repair, repair) : null;
    this.host.requestUpdate();
  }

  measureTabScrollEdges(fromScrollOverflow = false): void {
    this.measureDrawerMode();
    const tablist = this.host.renderRoot.querySelector<HTMLElement>('[part~="tablist"]');
    if (tablist && this.menuMode) this.measureMenuTabs(tablist);
    else if (this._collapsedTabs.size) this.setCollapsedTabs(new Set());
    this.measureScrollEdgeAvailability(tablist, fromScrollOverflow);
  }

  readonly onTabListScroll = (event: Event): void => {
    this.measureScrollEdgeAvailability(event.currentTarget as HTMLElement);
  };

  scrollTabs(edge: 'start' | 'end'): void {
    const tablist = this.host.renderRoot.querySelector('[part~="tablist"]');
    if (!tablist || !isHtmlElement(tablist) || typeof tablist.scrollBy !== 'function') return;
    const step = Math.max(1, tablist.clientWidth * SCROLL_STEP_RATIO);
    const towardEnd = edge === 'end' ? 1 : -1;
    const physical = this.deps.effectiveDirection() === 'rtl' ? -towardEnd : towardEnd;
    tablist.scrollBy({
      left: step * physical,
      behavior: motionScrollBehavior(this.host),
    });
  }

  renderMore(rovingTab: string): TemplateResult {
    const shown = this._collapsedTabs.size > 0;
    const selected = this.isCollapsed(this.host.active);
    return html`<button type="button" part="overflow-trigger"
      role=${shown ? (this.host.noPanels ? nothing : 'tab') : 'presentation'}
      ?hidden=${!shown}
      aria-hidden=${shown ? nothing : 'true'}
      aria-haspopup="menu" aria-expanded=${String(this._menuOpen)}
      aria-selected=${this.host.noPanels ? nothing : String(selected)}
      ?data-current-overflow=${this.host.noPanels && selected}
      aria-controls=${this._menuOpen ? this.deps.baseId + '-overflow' : selected && !this.host.noPanels ? this.deps.panelId(this.host.active) : nothing}
      tabindex=${shown && (this.host.noPanels || this._moreFocused || this.isCollapsed(rovingTab)) ? 0 : -1}
      @click=${() => { if (this._menuOpen || this._pendingMenu) this.closeOverflow(true); else void this.openOverflow(); }}
    >${this.deps.localize('tabGroupMore')}${selected ? html`<span part="active-tab-indicator" aria-hidden="true"></span>` : nothing}</button>`;
  }

  renderOverflowMenu(): TemplateResult {
    // Bound flush here and in the other block wrappers: under an inherited white-space: pre*
    // the template's own line breaks would render as blank lines.
    return html`<div part="overflow-menu" role="menu" id=${this.deps.baseId + '-overflow'}
      aria-label=${this.deps.localize('tabGroupMore')} tabindex="-1" @keydown=${this.onMenuKeyDown}
      >${repeat(
        this.deps.tabs().filter((tab) => !tab.hidden && this.isCollapsed(tab.slotName)),
        (tab) => tab.slotName,
        (tab) => {
          const href = this.deps.isNavigable(tab) && tab.href;
          const control = href ? literal`a` : literal`button`;
          return staticHtml`<${control} type=${href ? nothing : 'button'} href=${href || nothing} part="overflow-item" role=${this.host.noPanels ? 'menuitem' : 'menuitemradio'} tabindex="-1"
          data-slot=${tab.slotName} aria-checked=${this.host.noPanels ? nothing : String(tab.slotName === this.host.active)}
          aria-current=${this.host.noPanels && tab.slotName === this.host.active ? 'page' : nothing}
          aria-keyshortcuts=${this.deps.isNavigable(tab) && tab.closable ? 'Delete' : nothing}
          aria-disabled=${String(!this.deps.isNavigable(tab))} ?disabled=${!this.deps.isNavigable(tab)}
          @click=${(event: MouseEvent) => this.deps.onControlClick(event, tab, true)}
        ><span class="overflow-item-label">${tab.label}</span><span class="overflow-item-reserve" aria-hidden="true" data-label=${tab.label}></span></${control}>`;
        },
      )}</div>`;
  }

  /** Whether the strip has overflowed, or always shows its controls. Until then they do nothing. */
  private scrollControlsBound = false;

  renderScrollControl(edge: 'start' | 'end'): TemplateResult | typeof nothing {
    // A drawer-enabled strip cannot determine its presentation before descriptor projection.
    // Wait for the first measured layout before creating either set of interactive controls.
    if (this.host.overflow === 'drawer' && (!this.deps.tabs().length || this._drawerMode)) {
      return nothing;
    }
    if (
      this.menuMode ||
      this.host.overflow === 'wrap' ||
      this.deps.isVertical() ||
      this.host.withoutScrollControls ||
      this.host.noScrollControls
    ) {
      return nothing;
    }
    const available = edge === 'start' ? this._scrollStartAvailable : this._scrollEndAvailable;
    // Kept once bound: a press that scrolls to the edge must still end on the button it began on.
    if (available || this.host.fixedScrollControls) this.scrollControlsBound = true;
    const bound = this.scrollControlsBound;
    const part =
      edge === 'start'
        ? 'scroll-button scroll-button__base scroll-button__button scroll-button-start scroll-button--start'
        : 'scroll-button scroll-button__base scroll-button__button scroll-button-end scroll-button--end';
    return html`<button
      type="button"
      part=${part}
      tabindex="-1"
      aria-hidden="true"
      ?hidden=${!this.host.fixedScrollControls && !available}
      data-inactive=${available ? nothing : ''}
      aria-label=${edge === 'start'
        ? this.deps.localize('scrollPrevious')
        : this.deps.localize('scrollNext')}
      @pointerdown=${bound ? this.onScrollControlPointerDown : nothing}
      @pointerup=${bound ? this.onScrollControlPointerEnd : nothing}
      @pointercancel=${bound ? this.onScrollControlPointerEnd : nothing}
      @lostpointercapture=${bound ? this.onScrollControlPointerEnd : nothing}
      @mousedown=${bound ? this.onScrollControlMouseDown : nothing}
      @click=${bound ? () => {
        if (available) this.scrollTabs(edge);
      } : nothing}
      ><span part="scroll-button-glyph" aria-hidden="true">${chevronIcon()}</span
    ></button>`;
  }

  renderDrawer(strip: TemplateResult): TemplateResult {
    const name = resolveAccessibleName(this.host, this.host.label) || this.deps.localize('navigation');
    const drawerId = this.deps.baseId + '-drawer';
    return staticHtml`<button type="button" part="overflow-trigger" data-drawer-trigger
      aria-label=${name} aria-haspopup="dialog" aria-controls=${drawerId} aria-expanded=${String(this._drawerExpanded)}
      @click=${() => { void this.openDrawer(); }}
    >${menuIcon()}</button>
    <${drawerTag} part="overflow-drawer" id=${drawerId} placement="start" label=${name}
      .strings=${this.host.strings}
      @lr-close=${(event: Event) => {
        if (event.target === event.currentTarget && this._drawerExpanded) {
          this._drawerExpanded = false;
          this.host.requestUpdate();
        }
      }}
    >${strip}</${drawerTag}>`;
  }

  private get relativeBreakpointUnit(): string | undefined {
    if (this.host.overflow !== 'drawer' || this.deps.isVertical()) return undefined;
    return RELATIVE_BREAKPOINT_RE.exec(this.host.mobileBreakpoint.trim())?.[1]?.toLowerCase();
  }

  private clearRelativeBreakpointObservation(): void {
    this.breakpointMetric?.remove();
    this.breakpointMetric = undefined;
    this.resizeView?.removeEventListener('resize', this.onWindowResize);
    this.resizeView = undefined;
  }

  private syncRelativeBreakpointObservation(): void {
    const unit = this.host.isConnected ? this.relativeBreakpointUnit : undefined;
    const view = this.host.ownerDocument.defaultView;
    if (this.resizeView && (this.resizeView !== view || (unit !== 'vw' && unit !== 'vh'))) {
      this.resizeView.removeEventListener('resize', this.onWindowResize);
      this.resizeView = undefined;
    }
    if (view && (unit === 'vw' || unit === 'vh') && this.resizeView !== view) {
      this.resizeView = view;
      view.addEventListener('resize', this.onWindowResize);
    }
    const parent =
      unit === 'rem'
        ? (this.host.ownerDocument.body ?? this.host.ownerDocument.documentElement)
        : unit === 'em'
          ? this.host.renderRoot
          : undefined;
    if (!parent) {
      this.breakpointMetric?.remove();
      this.breakpointMetric = undefined;
      return;
    }
    const desiredSize = unit === 'rem' ? '1rem' : '1em';
    if (
      this.breakpointMetric &&
      this.breakpointMetric.parentNode === parent &&
      this.breakpointMetric.style.inlineSize === desiredSize
    ) {
      this.scrollOverflow.observeExtra([this.breakpointMetric]);
      return;
    }
    this.breakpointMetric?.remove();
    const metric = this.host.ownerDocument.createElement('span');
    metric.setAttribute('aria-hidden', 'true');
    metric.style.cssText =
      'all:initial;position:fixed;inset-block-start:0;inset-inline-start:0;block-size:0;overflow:hidden;visibility:hidden;pointer-events:none;font-size:inherit';
    metric.style.inlineSize = desiredSize;
    parent.appendChild(metric);
    this.breakpointMetric = metric;
    this.scrollOverflow.observeExtra([metric]);
  }

  private readonly onWindowResize = (): void => {
    this.queueOverflowMeasurement(() => this.measureDrawerMode());
  };

  private queueOverflowMeasurement(measure: () => void): void {
    if (this.overflowMeasurePending) return;
    this.overflowMeasurePending = true;
    this.overflowMeasureFrame ??= new OwnerAnimationFrameWaiter(this.host);
    void this.overflowMeasureFrame.wait().then((current) => {
      this.overflowMeasurePending = false;
      if (current) measure();
    });
  }

  private measureMenuTabs(list: HTMLElement): void {
    const trigger = this.moreButton();
    const win = this.host.ownerDocument.defaultView;
    if (!trigger || !win || !list.clientWidth) return;
    const scaleX = layoutScale(list).x;
    const css = win.getComputedStyle(list);
    const gap = Number.parseFloat(css.columnGap) || 0;
    const available =
      list.clientWidth -
      (Number.parseFloat(css.paddingInlineStart) || 0) -
      (Number.parseFloat(css.paddingInlineEnd) || 0);
    // All original buttons stay measurable, including rich slotted labels. Read layout once
    // before changing the partition. Fractional widths matter across a long row of tabs.
    const buttons = Array.from(list.querySelectorAll<HTMLElement>('[part="tab"]'));
    const widths = buttons.map((button) => button.getBoundingClientRect().width / scaleX);
    const fullWidth = widths.reduce((sum, width, index) => sum + width + (index ? gap : 0), 0);
    const next = new Set<string>();
    if (fullWidth > available) {
      let used = trigger.getBoundingClientRect().width / scaleX;
      for (let i = 0; i < buttons.length; i++) {
        used += widths[i]! + gap;
        if (used > available) next.add(buttons[i]!.dataset['slot']!);
      }
    }
    this.setCollapsedTabs(next);
  }

  private setCollapsedTabs(next: Set<string>): void {
    const before = this._collapsedTabs;
    if (before.size === next.size && [...next].every((name) => before.has(name))) return;
    const focused = shadowFocusTarget(this.host);
    const onMore = focused === this.moreButton() && focused !== null;
    const focusedName = focused?.getAttribute('data-slot');
    const inMenu = !!focused && this.menuPanel()?.contains(focused);
    this._collapsedTabs = next;
    this.stripContentChanged = true;
    // Showing More for the first time gives it a non-zero width, so re-partition after render.
    if (before.size === 0 && next.size > 0) this.menuRemeasurePending = true;
    this.host.requestUpdate();
    if ((inMenu && focusedName && !next.has(focusedName)) || !next.size) this.closeOverflow(false);
    if (!next.size) this._moreFocused = false;
    if (
      (focusedName && before.has(focusedName) !== next.has(focusedName)) ||
      ((onMore || inMenu) && !next.size)
    ) {
      const name = focusedName ?? this.deps.rovingTab();
      this.deps.scheduleAfterUpdate(() => this.deps.focusTabButton(name), 'tab-overflow-focus');
    }
  }

  private readonly onMenuKeyDown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    if (event.key === 'Tab') {
      // Put native sequential navigation back at the trigger before the browser handles Tab.
      this.closeOverflow(true);
      return;
    }
    // Bound on the overflow menu itself.
    const items = Array.from(
      (event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(
        '[part="overflow-item"][aria-disabled="false"]',
      ),
    );
    const current = items.findIndex((item) => event.composedPath().includes(item));
    if ((event.key === ' ' || event.key === 'Spacebar') && items[current]?.localName === 'a') {
      event.preventDefault();
      if (!isRepeatedActivationKey(event)) items[current]?.click();
      return;
    }
    if (event.key === 'Delete') {
      const name = items[current]?.dataset['slot'];
      const tab = this.deps.tabs().find((candidate) => candidate.slotName === name);
      if (!tab?.closable || !this.deps.isNavigable(tab)) return;
      event.preventDefault();
      if (!isRepeatedActivationKey(event)) tab.element.requestCloseFromOwner();
      return;
    }
    const index = resolveListMove(event, { current, count: items.length, orientation: 'vertical' });
    if (index !== null) {
      event.preventDefault();
      items[index]?.focus();
    }
  };

  private measureScrollEdgeAvailability(
    tablist: HTMLElement | null,
    reuseControllerEdges = false,
  ): void {
    if (
      !tablist ||
      this.deps.isVertical() ||
      this.menuMode ||
      this._drawerMode ||
      this.host.overflow === 'wrap'
    ) {
      this.setTabScrollEdges(false, false, tablist);
      return;
    }
    if (reuseControllerEdges) {
      this.setTabScrollEdges(
        tablist.hasAttribute('data-scroll-start'),
        tablist.hasAttribute('data-scroll-end'),
        tablist,
      );
      return;
    }
    const { atStart, atEnd } = scrollEdgePosition(
      tablist,
      true,
      this.deps.effectiveDirection() === 'rtl',
    );
    this.setTabScrollEdges(!atStart, !atEnd, tablist);
  }

  private setTabScrollEdges(start: boolean, end: boolean, tablist?: HTMLElement | null): void {
    if (tablist) {
      if (tablist.hasAttribute('data-scroll-start') !== start) {
        tablist.toggleAttribute('data-scroll-start', start);
      }
      if (tablist.hasAttribute('data-scroll-end') !== end) {
        tablist.toggleAttribute('data-scroll-end', end);
      }
    }
    if (start === this._scrollStartAvailable && end === this._scrollEndAvailable) return;
    this._scrollStartAvailable = start;
    this._scrollEndAvailable = end;
    this.host.requestUpdate();
  }

  private readonly onScrollControlMouseDown = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private readonly onScrollControlPointerDown = (event: PointerEvent): void => {
    const control = event.currentTarget as HTMLButtonElement;
    // An exhausted fixed control is a no-op, so there is no press to show or pointer to hold.
    if (control.hasAttribute('data-inactive')) return;
    control.setAttribute('data-pressed', '');
    capturePointer(control, event.pointerId);
  };

  private readonly onScrollControlPointerEnd = (event: PointerEvent): void => {
    const control = event.currentTarget as HTMLButtonElement;
    control.removeAttribute('data-pressed');
    releasePointer(control, event.pointerId);
  };

  private readonly openDrawer = async (): Promise<void> => {
    const drawer = this.host.renderRoot.querySelector<HTMLElementTagNameMap['lr-drawer']>(
      '[part="overflow-drawer"]',
    );
    if (!drawer) return;
    if (typeof drawer.show !== 'function') {
      if (
        !(await loadLazyChildren('tab-group', this.host.renderRoot)) ||
        typeof drawer.show !== 'function'
      ) {
        return;
      }
    }
    if (!this.host.isConnected || !this._drawerMode || !this.host.renderRoot.contains(drawer)) {
      return;
    }
    void drawer.show({
      returnFocusTo: () => this.moreButton() ?? this.deps.tabButton(this.deps.rovingTab()),
    });
    if (this._drawerExpanded !== drawer.open) {
      this._drawerExpanded = drawer.open;
      this.host.requestUpdate();
    }
  };
}
