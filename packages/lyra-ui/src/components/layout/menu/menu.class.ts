export type {} from './menu-item.class.js';
import { maxCssTime } from '../../../internal/css-motion-time.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import type { Placement } from '@floating-ui/dom';
import {
  LyraElement,
  type LyraEventDetailSnapshot,
} from '../../../internal/lyra-element.js';
import {
  deferredPlaceReady as place,
  syncTopLayerRelease,
  topLayerPlacement,
  waitForDeferredPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { foldSearchText } from '../../../internal/search-haystack.js';
import { TypeAheadBuffer, type TypeAheadMemo } from '../../../internal/type-ahead-buffer.js';
import { isRovingItemExposed, type RovingItemStates } from '../../../internal/accessibility-exposure.js';
import { isRovingTargetEnabled, resolveListMove } from '../../../internal/list-navigation.js';
import {
  isRepeatedActivationKey,
  shouldIgnoreNavigationKey,
} from '../../../internal/key-guards.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import { isRtl, rtlAwarePlacement } from '../../../internal/rtl.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { activateNonmodalOverlay } from '../../../internal/nonmodal-overlay-manager.js';
import { resolveAccessibleTrigger } from '../../../internal/accessible-trigger.js';
import type { LyraSize } from '../../../internal/variants.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { collectFocusableElements, isComposedFocusAvailable, nearestFirst } from '../../../internal/focus-navigation.js';
import { styles } from './menu.styles.js';
import { drillsDown, MenuDrilldown, RETURNED, rootMenu, type LyraMenuSubmenuLayout } from './menu-drilldown.js';
import { assignedSubmenu } from './menu-submenu-assignment.js';
import type { LyraMenuItem } from './menu-item.class.js';
import {
  menuItemOwner,
  submenuPanelController,
  type ContainedMenuOwner,
  type MenuFocusTarget,
  type MenuItemOwned,
  type MenuItemOwner,
  type SubmenuPanelController,
} from '../../../internal/menu-shared.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { tag } from '../../../internal/prefix.js';
import { activeFocusFromHost, captureFocusContinuity, composedParentElement, isFocusLost, safeDeepActiveElement } from '../../../internal/active-element.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { literalSetConverter, optionalStringConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_menuBack } from '../../../internal/default-strings/layout.generated.js';
import { LYRA_DEFAULT_menuLabel } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { MenuFocusTarget } from '../../../internal/menu-shared.js';
export type { LyraMenuSubmenuLayout } from './menu-drilldown.js';

/** WA-compatible selection detail. The complete item keeps `value`, checkbox state, and any
 * consumer metadata available without translating the activation into a lossy string. */
export interface MenuItemSelectDetail {
  readonly item: LyraMenuItem;
}

/** Where a submenu prefers to sit: beside its parent row, on the inline-end side. Resolved
 *  through `rtlAwarePlacement` and then flipped by `place()` when it does not fit. */
const SUBMENU_PLACEMENT: Placement = 'right-start';
// Preserve side and alignment fallbacks first, then use the other axis when neither side can
// accommodate the submenu. Measuring only beside a full-width parent can leave a sliver of width.
const SUBMENU_FALLBACK_PLACEMENTS: Placement[] = ['right-end', 'left-start', 'left-end', 'bottom-start', 'top-start'];
// Floating UI mirrors bottom-start alignment from the floating element's direction.
const MENUBAR_PLACEMENT: Placement = 'bottom-start';

/** How long the pointer must rest on a submenu parent before its submenu opens, in ms. Short
 *  enough not to feel sticky, long enough that sweeping the cursor down a list opens nothing. */
const SUBMENU_OPEN_DELAY = 150;

/** How long an open submenu survives the pointer leaving its parent row, in ms. This is the
 *  tolerance that lets the cursor cut diagonally across the rows below on its way to the
 *  submenu -- deliberately longer than the open delay, so crossing a *sibling* submenu parent
 *  in transit neither dismisses the open one nor opens the sibling. */
const SUBMENU_CLOSE_DELAY = 300;

/** Nested `lr-select` events a stay-open dropdown menu has claimed. Marking the event here, instead
 *  of cancelling it, keeps the submenus and ancestor menus on its path open without reporting a
 *  `defaultPrevented` that no consumer asked for. */
const stayOpenSelections = new WeakSet<Event>();

function isLyraMenuItemElement(value: unknown): value is LyraMenuItem {
  if (!isHtmlElement(value)) return false;
  return (
    value.localName === tag('menu-item') ||
    value.localName === tag('dropdown-item')
  );
}

function isLyraMenuElement(value: unknown): value is LyraMenu {
  return isHtmlElement(value) && value.localName === tag('menu');
}

export interface LyraMenuEventMap {
  'lr-select': CustomEvent<LyraEventDetailSnapshot<MenuItemSelectDetail>>;
}

/** Guards `registerMenuWidthScale()` so the document-global registration is attempted once per
 * page, not once per menu. Module scope, never touched at import time: `menu.class.ts` is the
 * side-effect-free half of the tree-shaking split, so the call itself lives in
 * `connectedCallback()`. */
const registeredMenuWidths = new WeakSet<Document>();

/** Types `--_lr-menu-max-inline-size`, the private name `menu.styles.ts` reads the public width
 * ceiling through, as `<length-percentage>` with a `100%` initial value.
 *
 * Without it, `--lr-menu-max-inline-size: none` — the uncap value every sibling width hook in this
 * library takes — makes `max-inline-size: min(clamp, hook, 100%)` invalid at computed-value time,
 * so the property falls back to its initial `none` and the viewport clamp and container allocation
 * are discarded along with the hook: the menu then paints wider than the viewport, the exact
 * opposite of the documented guarantee. Registered, an out-of-syntax value is invalid at
 * computed-value time for this one name and computes to `100%`, which is the "uncap to the
 * container" the consumer meant, while the clamp survives in the surrounding `min()`.
 *
 * This is done from script rather than with an `@property` rule in the stylesheet because an
 * `@property` rule inside a shadow-root stylesheet registers nothing in any current engine — it
 * parses and is then ignored, which is precisely the silently-inert CSS this library refuses to
 * ship. Registration is document-global, so `inherits: false` plus a per-surface assignment keeps
 * the fallback deterministic rather than inherited from an ancestor menu. */
function registerMenuWidthScale(doc: Document): void {
  const css = doc.defaultView?.CSS;
  if (!css?.registerProperty || registeredMenuWidths.has(doc)) return;
  registeredMenuWidths.add(doc);
  try {
    css.registerProperty({
      name: '--_lr-menu-max-inline-size',
      syntax: '<length-percentage>',
      inherits: false,
      initialValue: '100%',
    });
  } catch {
    // Already registered — by an earlier copy of this library on the page, or by the application
    // itself. The registration is global and identical, so a rejected second attempt IS the
    // success case; an engine that lacks the API entirely was filtered out above.
  }
}

/**
 * `<lr-menu>` — the inline semantic controller mapped from `<sl-menu>`. It owns the
 * `role="menu"` list, real roving focus, wrapping Arrow/Home/End navigation, typeahead, and the
 * single canonical `lr-select` event. Wrap it in `<lr-dropdown>` when a trigger, positioned popup,
 * open state, lifecycle events, or imperative overlay methods are required; those concerns belong
 * to the dropdown shell rather than being duplicated on the menu.
 * Background item removal or disablement repairs the roving stop without taking focus from
 * outside controls or the header/footer. Displacing the focused item rehomes actual focus.
 *
 * An `<lr-menu-item>` with `<lr-menu slot="submenu">` uses a private, symbol-keyed presentation
 * controller. ArrowRight steps into the submenu and ArrowLeft returns (mirrored under RTL),
 * Enter/Space open the branch, Escape and outside pointer dismissal close only the innermost
 * branch, hover uses an intent delay, and at most one submenu per level stays open. This internal
 * shell does not add root-menu attributes, methods, parts, or lifecycle events.
 *
 * With `submenu-layout="drilldown"` a submenu opens in place of the rows instead: activating a parent
 * row shows its submenu in the same panel, below a row that leads back. Nothing opens on hover, and
 * Escape and the arrow key against the reading direction go one level up.
 *
 * Selection is always one cancelable `lr-select` carrying the complete item. A nested selection
 * bubbles through every ancestor without translation or re-emission; preventing it anywhere keeps
 * the current branch open. Item-to-menu activation uses private owner plumbing, so neither
 * `lr-menu-item-select` nor `lr-menu-select` is part of the public contract.
 *
 * @customElement lr-menu
 * @slot - `<lr-menu-item>`/`<lr-dropdown-item>` rows, `<lr-menu-label>` captions, and `<hr>` or
 * `<lr-divider>` separators between groups (native `<hr>` already carries an implicit `separator`
 * role, matching what `role="menu"` expects between item groups). Any other default-slot content
 * is unsupported in this slot: native slot projection does not give it menu semantics or
 * keyboard navigation. Put other content in the `header` or `footer` slot below.
 * Content forwarded by a dropdown retains that component's free-form default-slot contract.
 * @slot header - Composed content rendered above the items and *outside* the
 * `role="menu"` list — a filter/search field, a section title, a summary row.
 * Keeps its own full default keyboard behavior, is reachable with Tab from
 * the items, and is ARIA-valid (arbitrary content inside `role="menu"` is
 * not). Collapses to no box at all while unfilled.
 * @slot footer - Same as `header`, rendered below the items — an
 * "Apply"/"Done" button, a link to a fuller settings page, a count.
 * @event lr-select - WA-compatible selection event carrying `detail: { item }`. Cancelable;
 *   preventing it keeps the current menu/submenu chain open. Emitted once by the menu that owns
 *   the activated item and allowed to bubble through ancestors without translation/re-emission.
 * @csspart header - The wrapper around the `header` slot, above the list and
 * outside `role="menu"`. `display: none` while the slot is unfilled.
 * @csspart list - The `role="menu"` container wrapping the default slot.
 * @csspart back - The row that leads one level up, first in a submenu with
 *   `submenu-layout="drilldown"`. Its own parts are those of the parent row's element.
 * @csspart footer - The wrapper around the `footer` slot, below the list and
 * outside `role="menu"`. `display: none` while the slot is unfilled.
 * @cssprop [--lr-menu-max-inline-size=var(--lr-size-20rem)] - Width ceiling of the standalone menu
 *   surface and of a submenu's own surface. Takes a length or a percentage; `100%` and `none` both
 *   uncap it to the container, and any other value outside `<length-percentage>` is treated as
 *   `none` rather than silently dropping the cap's safety terms. The viewport clamp and the
 *   container allocation are applied outside this name, so no value can make a menu overflow
 *   either. A contained menu (inside `lr-dropdown`) sizes from its dropdown and is unaffected.
 * @cssprop [--lr-menu-min-inline-size=var(--lr-size-10rem)] - Width floor of the same two
 *   surfaces. Lower it alongside `--lr-menu-max-inline-size` to make a menu narrower than 10rem;
 *   the floor wins over the authored ceiling, so capping alone cannot go below it. The viewport
 *   and available container or positioned width still bound the floor, including at text zoom.
 * @cssprop [--lr-menu-max-block-size=var(--lr-size-20rem)] - Block-size ceiling of `[part="list"]`
 *   (and of a submenu's surface), past which the list scrolls. Applies inside `lr-dropdown` too; the
 *   positioned available space still caps it there.
 * @cssprop [--lr-menu-padding=var(--lr-space-xs)] - Padding of `[part="list"]`, including inside
 *   `lr-dropdown`. Read only through a `var()` fallback, so a menu or any ancestor can set it.
 * @cssprop [--lr-menu-gap=0] - Gap between the rows of `[part="list"]`.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 *   on the standalone menu surface and on a submenu's own surface. A contained menu (inside
 *   `lr-dropdown`) paints no surface of its own, so it is unaffected.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge
 *   colour, on the same two surfaces. The header/footer dividing rules and a slotted `hr` are
 *   deliberately excluded: they separate content, they do not draw the surface's own edge.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, on the
 *   same two surfaces.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored submenu
 *   surface.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for the private
 *   submenu surface's `fixed` default, read from computed style when a submenu is (re)positioned.
 *   Set it once on `:root`, a theme, or one clipping ancestor to change every unset submenu
 *   beneath it; an unrecognized value falls back to `fixed`.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width honored by the
 *   scrolling `list`; set on `:root` or any ancestor to retune every internal scroll container.
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level scrollbar gutter honored by the
 *   scrolling `list`; see `--lr-theme-scrollbar-width`.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then
 *   track) honored by the scrolling `list`; see `--lr-theme-scrollbar-width`.
 * @status stable
 * @since 4.0.0
 */
export class LyraMenu extends LyraElement<LyraMenuEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    menuBack: LYRA_DEFAULT_menuBack,
    menuLabel: LYRA_DEFAULT_menuLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-select',
  ]);
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-select': Object.freeze(['item']),
  });

  static override styles = [LyraElement.styles, styles];

  @state() private presentationOpen = false;
  // Starts hidden: mirrors the shipped lr-select/lr-combobox `listboxHidden` remediation so a
  // settled-closed `.submenu-surface` leaves layout instead of only losing visibility/opacity
  // once it has been opened at least once -- see `.submenu-surface[hidden]` in menu.styles.ts.
  @state() private presentationHidden = true;
  private presentationHideWatcher?: () => void;
  private submenuAnchor: HTMLElement | null = null;
  private submenuStateChange: ((open: boolean) => void) | null = null;
  private submenuHidden: (() => void) | null = null;

  /** Accessible name for the `role="menu"` list — override with something
   *  specific (e.g. "Row actions") when a page has more than one menu.
   *  Localized (`menuLabel`) when omitted. Any supplied string, including
   *  `"Menu"` or an empty string, remains literal. A host-level
   *  `aria-label` attribute takes precedence over both this prop and the
   *  localized default, including an explicit empty `aria-label=""`; a
   *  whitespace-only one counts as absent. */
  @property({ converter: optionalStringConverter }) label?: string | undefined;

  /**
   * Shows every submenu this menu opens, nested submenus included, in the browser top layer
   * wherever the native Popover API exists, so it paints above every page layer whatever the
   * stacking contexts around it. Use it for a menu inside a fixed or sticky header, toolbar or
   * rail with its own `z-index` that a sibling surface stacked higher would otherwise cover: such
   * an ancestor is only a stacking context, not a containing block, so the automatic top-layer
   * escape never applies, and no `z-index` on a submenu can lift it out of that ancestor's
   * context. While set, submenus are placed with the `fixed` strategy whatever
   * `--lr-positioning-strategy` resolves to; no DOM node moves, so anchoring, RTL placement,
   * focus, Escape and the show/hide transition are unchanged. A submenu stays promoted through its
   * hide transition and leaves the top layer once it settles closed. An enclosing menu's or
   * `<lr-menubar>`'s `top-layer` applies too. Stacking contexts are deliberately not detected
   * automatically. Without native Popover API support a submenu keeps its ordinary `z-index`
   * stacking. Same contract as `<lr-dropdown>`'s `top-layer`. Changes to this menu's own or an
   * enclosing menu's `top-layer` apply live while a submenu is open; `<lr-menubar>`'s applies the
   * next time a menu opens.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;

  /**
   * Where submenus open. `flyout` opens them beside their row. `drilldown` shows them in place of the
   * rows, for narrow panels and touch: only the open level is shown, and closing the menu returns to
   * the first one. The outermost menu decides for all its submenus; menus of an `<lr-menubar>` each
   * decide for themselves. Changing it closes an open submenu.
   * @default 'flyout'
   */
  @property({ attribute: 'submenu-layout', converter: literalSetConverter(['flyout', 'drilldown'], 'flyout') })
  submenuLayout: LyraMenuSubmenuLayout = 'flyout';

  /** @internal */
  readonly drilldown = new MenuDrilldown(this);
  private syncedBackRow: LyraMenuItem | null = null;

  /** @internal Supplies only the menu interaction engine inside another component's popup. */
  @property({ type: Boolean, attribute: false }) dropdownContained = false;

  /** @internal Owner of a contained engine's open/focus-return lifecycle. */
  dropdownOwner: ContainedMenuOwner | null = null;

  private _dropdownOpen = false;
  /** Open state supplied by the containing dropdown shell when the menu is rendered inside it. */
  @property({ type: Boolean, attribute: false })
  get dropdownOpen(): boolean {
    return this._dropdownOpen;
  }
  set dropdownOpen(next: boolean) {
    const normalized = Boolean(next);
    if (normalized === this._dropdownOpen) return;
    const old = this._dropdownOpen;
    this._dropdownOpen = normalized;
    this.presentationOpen = normalized;
    this.requestUpdate('dropdownOpen', old);
  }

  /** @internal Set by a containing dropdown whose outer popup owns a different semantic role (for
   * example, a dialog containing an action menu). The list always renders `role="menu"`, so this
   * is plain bookkeeping for that dropdown rather than reactive state. */
  dropdownRendersMenuRole = false;

  /** @internal Mirrors the mapped dropdown's default-close policy. */
  @property({ type: Boolean, attribute: false }) dropdownStayOpenOnSelect =
    false;

  /** @internal Density propagated by the mapped dropdown to its directly owned items. */
  @property({ attribute: false }) dropdownSize: LyraSize | undefined;

  /** @internal Accessible-name fallback supplied by a containing dropdown. The menu's own
   * host `aria-label` and explicit `label` remain authoritative. */
  @property({ attribute: false }) dropdownLabel: string | undefined;

  // Plain instance fields, not @state() -- render()'s template never reads
  // either (items render via the plain default <slot>; there is no
  // activeIndex-driven markup), so reactively scheduling a re-render on
  // every roving-focus move would only trigger Lit's "scheduled an update
  // after an update completed" dev-mode warning for no visual benefit --
  // both only drive imperative side effects (applyRovingTabIndex()/.focus()).
  private items: LyraMenuItem[] = [];
  private activeIndex = -1;
  // Initial assignment is collected from `firstUpdated()` as well; see
  // `collectInitialSlotAssignment` for the shared timing contract.
  @query('slot:not([name])') private itemsSlot?: HTMLSlotElement;
  private readonly hostDescription = new HostDescriptionController(
    this, () => this.renderRoot.querySelector<HTMLElement>('[part~="list"]'),
  );

  private cleanup?: DeferredOperationHandle;
  private presentationPositioned = false;
  private placedTopLayer?: boolean;
  private readonly docPointer = new DocumentPointerListener(this, (event) => this.onDocPointer(event));
  private menubarAnchored = false;
  private pendingFocus: MenuFocusTarget = 'first';
  private readonly submenuOpenTimer = new OwnedTimeout(this);
  private readonly submenuCloseTimer = new OwnedTimeout(this);
  /** The row the pending hover-intent close belongs to. */
  private submenuCloseTarget: LyraMenuItem | null = null;
  /** The item that last took focus through this list and has not since handed it to anything else.
   *  A row that becomes disabled, hidden, inert or detached drops focus to the document before the
   *  repair below runs; only this record tells that loss apart from a page where no row of this
   *  menu was focused at all, so a background change never pulls focus into an untouched menu. */
  private focusedItem: LyraMenuItem | null = null;
  /** Whether focus is anywhere in this submenu. A removed level can no longer ask the document. */
  private get holdsFocus(): boolean {
    return this.focusHeldIn !== undefined;
  }
  private set holdsFocus(held: boolean) {
    const doc = held ? this.ownerDocument : undefined;
    if (doc === this.focusHeldIn) return;
    for (const type of ['focusin', 'pointerdown']) {
      this.focusHeldIn?.removeEventListener(type, this.onFocusElsewhere, true);
      doc?.addEventListener(type, this.onFocusElsewhere, true);
    }
    this.focusHeldIn = doc;
  }
  private focusHeldIn: Document | undefined;
  /** Removing the focused element is no focus change that this menu hears of. The focus stays its own
   *  until something else takes it or the page is pressed. The page element itself takes none. */
  private readonly onFocusElsewhere = (event: Event): void => {
    const focused = this.focusedElement();
    if (event.composedPath().includes(this) || composedContains(this, focused)) return;
    if (event.type === 'pointerdown' || !isFocusLost(focused, this.ownerDocument)) this.holdsFocus = false;
  };
  private readonly listId = nextId('menu-list');
  private readonly owningMenu: MenuItemOwner = {
    // Items register only once the rendered default slot assigns them.
    ownsItem: (item) => this.itemsSlot!.assignedElements({ flatten: true }).includes(item),
    activate: (item) => this.onOwnedItemSelect(item),
    uncheckRadioGroup: (item, group) => this.uncheckRadioGroupSiblings(item, group),
  };
  private readonly typeBuffer = new TypeAheadBuffer(this, foldSearchText);
  private readonly typeAheadLabels: TypeAheadMemo = new WeakMap();

  /** @internal Symbol-keyed so submenu overlay mechanics never become a second public menu API. */
  readonly [submenuPanelController] = this.createSubmenuController();

  private createSubmenuController(): SubmenuPanelController {
    const menu = this;
    return {
      get open(): boolean {
        return menu.submenuAnchor !== null && menu.presentationOpen;
      },
      attach(anchor, onStateChange, options): void {
        if (menu.submenuAnchor && menu.submenuAnchor !== anchor) {
          menu.closePresentation();
          menu.drilldown.release();
        }
        menu.menubarAnchored = options?.menubar === true;
        menu.submenuAnchor = anchor;
        menu.submenuStateChange = onStateChange;
        menu.submenuHidden = options?.onHidden ?? null;
        menu.syncPresentationState();
        menu.requestUpdate();
      },
      detach(anchor): void {
        if (menu.submenuAnchor !== anchor) return;
        // The focused element may have left first, with focus on nothing now. For a row that left, its
        // menu finds the nearest one, unless the browser moved the focus along with the row.
        const held = menu.presentationOpen && menu.holdsFocus;
        const { rowLeft } = menu.drilldown;
        const handsBack = held && (rowLeft ? composedContains(menu, menu.focusedElement()) : menu.drilldown.parentStaysOpen);
        if (held && rowLeft) menu.drilldown.recoverFocus();
        if (handsBack) menu.holdsFocus = false;
        menu.closePresentation({ focusTrigger: handsBack });
        menu.drilldown.release();
        menu.submenuAnchor = null;
        menu.menubarAnchored = false;
        menu.submenuStateChange = null;
        menu.submenuHidden = null;
        menu.cleanup?.();
        menu.cleanup = undefined;
        menu.syncPresentationState();
        menu.requestUpdate();
      },
      async show(focus = 'first'): Promise<void> {
        if (!menu.submenuAnchor) return;
        const anchor = menu.submenuAnchor;
        if (!menu.menubarAnchored) focus = menu.drilldown.enter(anchor as LyraMenuItem, focus);
        const unchanged = captureFocusContinuity(menu);
        // The enclosing menu may finish placing and focus this opener before its submenu settles.
        const retainsFocus = () => unchanged() || menu.focusedElement() === anchor;
        menu.openingFocus = retainsFocus;
        menu.openPresentation(focus);
        await menu.updateComplete;
        await menu.focusAfterPlacement(focus, retainsFocus);
      },
      async hide(options): Promise<void> {
        menu.closePresentation(options);
        await menu.updateComplete;
      },
    };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    registerMenuWidthScale(this.ownerDocument);
    if (this.hasUpdated) {
      const slot =
        this.renderRoot.querySelector<HTMLSlotElement>('slot:not([name])');
      if (slot) this.syncItemsFromSlot(slot, true);
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // `slotchange` only fires when a slot's assigned nodes actually *change*,
    // so a slot that starts (and stays) empty never fires one at all. The
    // header/footer wrappers and the divider borders are driven off these
    // attributes, so seed them once from the real slots after the first render.
    this.syncRegionState();
    this.syncPresentationState();
    // Seed the registry so items present at connect participate in keyboard navigation. Its
    // identity/order check makes duplicate delivery a no-op; defer so both paths use event-like
    // timing (see collectInitialSlotAssignment()).
    const slot = this.itemsSlot;
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => this.syncItemsFromSlot(s));
    });
  }

  /** A root mapped menu is inline; only an owning menu item installs the private submenu shell. */
  private get hasStandalonePresentation(): boolean {
    return !this.dropdownContained && !this.submenuAnchor;
  }

  /** @internal */
  get interactionOpen(): boolean {
    return this.hasStandalonePresentation || this.presentationOpen;
  }

  /** Keeps the inline mapped shape visible and gives it one keyboard entry point. */
  private syncPresentationState(): void {
    const standalone = this.hasStandalonePresentation;
    this.toggleAttribute('data-inline', standalone);
    this.toggleAttribute('data-submenu', this.submenuAnchor !== null);
    this.toggleAttribute('data-contained', this.dropdownContained);
    if (standalone) {
      const active =
        this.activeIndex >= 0 ? this.items[this.activeIndex] : undefined;
      if (!active || !this.canTakeStop(active)) {
        this.activeIndex = this.firstStop();
      }
    } else if (!this.presentationOpen) {
      this.activeIndex = -1;
    }
    this.applyRovingTabIndex();
  }

  private onRegionSlotChange = (): void => {
    this.syncRegionState();
  };

  /**
   * Reflects "is this slot filled?" onto the host so the stylesheet can collapse an unfilled
   * header/footer wrapper to no box at all, and can skip the divider border next to an empty
   * list. `:empty` cannot do this job: Chromium's `:empty` does not ignore the whitespace-only
   * text nodes Lit leaves inside a part, so a `[part='header']:empty` rule never matches.
   *
   * The polarity is deliberate -- `data-has-header`/`data-has-footer` are *absent* for a menu
   * with neither slot filled, and `data-list-empty` is absent for a menu that has items, so the
   * overwhelmingly common shape gains no host attribute of any kind.
   */
  private syncRegionState(): void {
    // Every caller runs after the first render, which created the region slots.
    const assigned = (selector: string): number =>
      this.renderRoot
        .querySelector<HTMLSlotElement>(selector)!
        .assignedElements({ flatten: true }).length;
    this.toggleAttribute(
      'data-has-header',
      assigned('slot[name="header"]') > 0
    );
    this.toggleAttribute(
      'data-has-footer',
      assigned('slot[name="footer"]') > 0
    );
    this.toggleAttribute('data-list-empty', assigned('slot:not([name])') === 0);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Cleared before render, not in `updated()`: `updated()`'s own `reposition()` call below
    // measures `.submenu-surface` synchronously, so the render it follows must already have
    // dropped `[hidden]`. Gated on
    // `submenuAnchor`: a standalone/dropdown-contained menu never renders `.submenu-surface` at
    // all (see `render()`), so `presentationHidden` would otherwise churn -- and, written
    // synchronously from `updated()`'s own close branch below, trip Lit's dev "scheduled an update
    // after an update completed" warning -- for a value no template ever reads.
    if (this.presentationOpen && this.submenuAnchor) {
      this.cancelPresentationHideWatch();
      this.presentationHidden = false;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const back = this.drilldown.backRow;
    if (back !== this.syncedBackRow) {
      this.syncedBackRow = back;
      this.syncItemsFromSlot(this.itemsSlot!);
    }
    if (
      changed.has('presentationOpen') ||
      changed.has('dropdownOpen') ||
      changed.has('dropdownContained')
    ) {
      this.cleanup?.();
      this.cleanup = undefined;
      this.presentationPositioned = false;
      if (this.presentationOpen) {
        if (this.submenuAnchor) {
          if (this.isConnected) {
            if (!this.drilldown.active) this.docPointer.bind();
            if (!this.menubarAnchored && !this.submenuOverlay?.isActive()) {
              this.submenuOverlay = activateNonmodalOverlay({
                host: this,
                panel: () => this.renderRoot.querySelector<HTMLElement>('.submenu-surface'),
                onEscape: () =>
                  this.closePresentation({
                    focusTrigger: composedContains(this, this.focusedElement()),
                  }),
                restoreFocusTo: () => {
                  const anchor = this.submenuAnchor;
                  return anchor?.isConnected && anchor.ownerDocument === this.ownerDocument
                    ? resolveAccessibleTrigger(anchor)
                    : null;
                },
              });
            }
          }
          this.reposition();
        } else {
          this.deactivateSubmenuOverlay();
          this.docPointer.unbind();
          this.presentationPositioned = true;
          this.focusRoving(this.pendingFocus);
        }
      } else {
        this.deactivateSubmenuOverlay();
        this.docPointer.unbind();
        this.resetTypeAhead();
        this.activeIndex = -1;
        this.applyRovingTabIndex();
        this.clearSubmenuTimers();
        this.closeSubmenus();
        this.removeAttribute(RETURNED);
        // No `else` branch: without a `submenuAnchor`, `willUpdate()` never clears
        // `presentationHidden` in the first place (see its comment), so it is already settled
        // `true` here.
        if (this.submenuAnchor) this.schedulePresentationHide();
      }
    }
    if (changed.has('dropdownContained')) {
      this.syncPresentationState();
    }
    if (changed.has('dropdownSize')) this.applyDropdownSize();
    if (changed.has('submenuLayout') && changed.get('submenuLayout') !== undefined) {
      const opened = this.openSubmenuItem();
      if (opened && composedContains(opened, this.focusedElement())) opened.focus();
      this.closeSubmenus();
    }
    if (changed.has('topLayer') && changed.get('topLayer') !== undefined) {
      this.refreshSubmenuTopLayer();
      // An enclosing menu's `top-layer` applies to every open submenu inside it.
      for (const menu of this.nestedMenus()) menu.refreshSubmenuTopLayer?.();
    }
  }

  /** @internal Re-places this submenu, while open, in the layer its own or an ancestor's
   *  `top-layer` now selects. */
  refreshSubmenuTopLayer(): void {
    if (this.hasUpdated && this.presentationOpen && this.submenuAnchor) this.reposition();
  }

  /** Every menu nested beneath this one: authored submenus in its light DOM, and the panels that
   *  direct-item submenus generate inside their parent rows' shadow roots. */
  private nestedMenus(): LyraMenu[] {
    const menus = Array.from(this.querySelectorAll<LyraMenu>(tag('menu')));
    for (const row of this.querySelectorAll(`${tag('menu-item')}, ${tag('dropdown-item')}`)) {
      const generated = row.shadowRoot?.querySelector<LyraMenu>('[data-generated-submenu]');
      if (generated) menus.push(generated);
    }
    return menus;
  }

  /** Whether this submenu opens in the top layer: its own `topLayer`, an enclosing menu's, or the
   *  owning menubar's. Enclosing is composed, so a panel generated inside a row's shadow root
   *  still follows the menus around that row. */
  private submenuTopLayer(anchor: HTMLElement): boolean {
    if (this.topLayer) return true;
    const menuTag = tag('menu');
    const menubarTag = tag('menubar');
    for (let node: Element | null = anchor; node; node = composedParentElement(node)) {
      if (
        (node.localName === menuTag || node.localName === menubarTag) &&
        (node as HTMLElement & { topLayer?: boolean }).topLayer === true
      ) return true;
    }
    return false;
  }

  private reposition(): void {
    this.cleanup?.();
    this.cleanup = undefined;
    this.presentationPositioned = this.drilldown.active;
    if (this.drilldown.active) return;
    const popup = this.renderRoot.querySelector(
      '.submenu-surface'
    ) as HTMLElement | null;
    if (this.submenuAnchor && popup) {
      const placement = this.menubarAnchored
        ? MENUBAR_PLACEMENT
        : rtlAwarePlacement(SUBMENU_PLACEMENT, this);
      const topLayer = this.submenuTopLayer(this.submenuAnchor);
      this.placedTopLayer = syncTopLayerRelease(popup, this.placedTopLayer, topLayer);
      this.cleanup = place(this.submenuAnchor, popup, {
        placement,
        flipFallbackPlacements: this.menubarAnchored
          ? undefined
          : SUBMENU_FALLBACK_PLACEMENTS.map(candidate => rtlAwarePlacement(candidate, this)),
        ...topLayerPlacement(topLayer, resolveEffectivePositioningStrategy(this, undefined, 'fixed')),
        onPlaced: ({ placement: placed }) => { popup.dataset['side'] = placed.split('-')[0]; },
      });
    }
  }

  private cancelPresentationHideWatch(): void {
    this.presentationHideWatcher?.();
    this.presentationHideWatcher = undefined;
  }

  /** Waits for `.submenu-surface`'s own real CSS exit transition (read live, so a consumer's
   *  `--lr-transition-fast` override is honored) before removing it from layout -- the same
   *  transition-settle shape as `toast-item.class.ts`'s `waitForVisualCompletion`, kept local
   *  here since submenu placement is already this component's own private mechanism. Every path,
   *  including the immediate no-transition ones, defers the actual `@state` write a microtask:
   *  this runs synchronously from `updated()`, and writing a reactive field there -- after this
   *  same update has already been marked complete -- trips Lit's dev "scheduled an update after
   *  an update completed" warning (see `firstUpdated()`'s identical microtask deferral elsewhere
   *  in this file). */
  private schedulePresentationHide(): void {
    this.cancelPresentationHideWatch();
    const surface = this.renderRoot.querySelector<HTMLElement>('.submenu-surface');
    const view = this.ownerDocument.defaultView;
    const style = surface && view ? view.getComputedStyle(surface) : undefined;
    const transitionMs = style
      ? maxCssTime(style.transitionDuration) + maxCssTime(style.transitionDelay)
      : 0;
    const waitForEvent = Boolean(surface && view && transitionMs > 0 && !prefersReducedMotion(this));
    let settled = false;
    let timeout: number | undefined;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      if (timeout !== undefined) view?.clearTimeout(timeout);
      surface?.removeEventListener('transitionend', onEnd);
      if (this.presentationHideWatcher === cancel) this.presentationHideWatcher = undefined;
      this.presentationHidden = true;
      this.submenuHidden?.();
    };
    const onEnd = (event: TransitionEvent): void => {
      if (event.target === surface) finish();
    };
    const cancel = (): void => {
      settled = true;
      if (timeout !== undefined) view?.clearTimeout(timeout);
      surface?.removeEventListener('transitionend', onEnd);
    };
    this.presentationHideWatcher = cancel;
    if (waitForEvent && surface && view) {
      surface.addEventListener('transitionend', onEnd);
      timeout = view.setTimeout(finish, transitionMs + 50);
    } else {
      queueMicrotask(finish);
    }
  }

  private openingFocus?: () => boolean;
  private submenuOverlay?: ReturnType<typeof activateNonmodalOverlay>;

  private deactivateSubmenuOverlay(): void {
    const handle = this.submenuOverlay;
    this.submenuOverlay = undefined;
    handle?.deactivate({ restoreFocus: false });
  }

  private async focusAfterPlacement(focus: MenuFocusTarget, retainsFocus: () => boolean): Promise<void> {
    if (!this.presentationOpen || !this.submenuAnchor) return;
    const positioned = this.presentationPositioned ||
      (this.cleanup !== undefined && await waitForDeferredPlacement(() => this.cleanup));
    if (!this.presentationOpen || !this.submenuAnchor) return;
    if (this.openingFocus !== retainsFocus) return;
    if (!positioned) {
      this.closePresentation();
      await this.updateComplete;
      return;
    }
    this.presentationPositioned = true;
    this.focusRoving(retainsFocus() ? focus : 'none');
    this.drilldown.settle();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.deactivateSubmenuOverlay();
    this.hostDescription.adopted();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.deactivateSubmenuOverlay();
    this.cleanup?.();
    this.cleanup = undefined;
    this.presentationPositioned = false;
    this.resetTypeAhead();
    this.clearSubmenuTimers();
    this.docPointer.unbind();
    this.drilldown.leave();
    if (this.presentationOpen && this.holdsFocus) this.drilldown.recoverFocus();
    this.drilldown.release();
    this.holdsFocus = false;
    this.focusedItem = null;
    for (const item of this.items) this.releaseItemOwner(item);
    this._dropdownOpen = false;
    this.presentationOpen = false;
    this.cancelPresentationHideWatch();
    this.presentationHidden = true;
    this.submenuStateChange?.(false);
  }

  /** @internal Focuses a contained dropdown menu through the shell that owns its lifecycle. */
  focusContained(focus: MenuFocusTarget = 'first'): void {
    if (this.dropdownContained && this.dropdownOwner) {
      if (this.dropdownOwner.open) {
        this.pendingFocus = focus;
        this.focusRoving(focus);
      } else {
        const transition = this.dropdownOwner.show();
        if (this.dropdownOwner.open) this.pendingFocus = focus;
        void transition;
      }
    }
  }

  private openPresentation(focus: MenuFocusTarget = 'first'): void {
    this.pendingFocus = focus;
    if (this.presentationOpen) {
      if (!this.submenuAnchor || this.presentationPositioned) this.focusRoving(focus);
    }
    else {
      this.presentationOpen = true;
      this.submenuStateChange?.(true);
    }
  }

  private closePresentation(options?: { focusTrigger?: boolean }): void {
    this.openingFocus = undefined;
    if (this.dropdownContained && this.dropdownOwner) {
      void this.dropdownOwner.hide(options);
      return;
    }
    if (!this.presentationOpen) return;
    const active = this.focusedElement();
    // A level that disappears in place always hands its focus back.
    const handsBack = options?.focusTrigger !== false && this.drilldown.returnsToParent && composedContains(this, active);
    this.drilldown.leave();
    if ((options?.focusTrigger || handsBack) && this.submenuAnchor) {
      const lost =
        !active ||
        active === this.ownerDocument.body ||
        active === this.ownerDocument.documentElement;
      if (lost || composedContains(this, active)) {
        resolveAccessibleTrigger(this.submenuAnchor).focus();
      }
    }
    this.deactivateSubmenuOverlay();
    this.presentationOpen = false;
    // A closed drilldown level keeps its way back until it is detached, for as long as it moves out.
    if (!this.drilldown.active) this.drilldown.release();
    this.submenuStateChange?.(false);
  }

  private onDocPointer = (e: PointerEvent): void => {
    const path = e.composedPath();
    if (path.includes(this)) return;
    if (this.submenuAnchor && path.includes(this.submenuAnchor)) return;
    this.closePresentation({ focusTrigger: false });
  };

  private onItemsSlotChange = (e: Event): void => {
    this.syncItemsFromSlot(e.currentTarget as HTMLSlotElement);
  };

  private syncItemsFromSlot(slot: HTMLSlotElement, reconnect = false): void {
    if (!this.isConnected) return;
    const assigned = this.assignedItems(slot);
    // Idempotent against being invoked twice for the very same slot assignment -- once from
    // `firstUpdated()`'s initial-slot-collection catch-up, and again from a real browser's own
    // initial `slotchange` for that same batch (see `collectInitialSlotAssignment`'s doc). Without
    // this guard the second call's `activeItemLostFocus` bookkeeping below would misread an
    // already-settled active item as one that "lost focus" during a reorder it never actually
    // underwent -- on the first call `previouslyActive` is `undefined` (nothing was active yet),
    // but by the second call it is already the item `syncPresentationState()` picked as the
    // default active item, so the identical heuristic that correctly recovers focus after a real
    // reorder would instead steal focus onto that item the moment ANYTHING else queries the
    // document's active element, even though nothing was ever focused and this pass changes
    // nothing. An ordinary later mutation (an item genuinely added/removed/reordered) always
    // changes this comparison and is unaffected.
    if (
      assigned.length === this.items.length &&
      assigned.every((item, index) => item === this.items[index])
    ) {
      if (reconnect) {
        this.observeItems();
        this.syncPresentationState();
      }
      return;
    }
    const previousItems = this.items;
    // A bounds check can't survive membership changes: adding, removing or
    // reordering items while open shifts survivors to new indices, so an
    // in-range activeIndex starts pointing at a different item. Re-resolve by
    // identity instead.
    const previouslyActive =
      this.activeIndex >= 0 ? this.items[this.activeIndex] : undefined;
    const previousIndex = this.activeIndex;
    const focusedBefore = this.focusedElement();
    const activeItemLostFocus =
      previouslyActive !== undefined &&
      this.heldFocus(previouslyActive, focusedBefore) &&
      // A row can keep the focus while it moves into another menu.
      !(focusedBefore && !composedContains(this, focusedBefore) && composedContains(previouslyActive, focusedBefore)
        && isComposedFocusAvailable(focusedBefore));
    this.items = assigned;
    const assignedItems = new Set(assigned);
    if (this.focusedItem && !assignedItems.has(this.focusedItem)) this.focusedItem = null;
    for (const item of previousItems) {
      if (!assignedItems.has(item)) this.releaseItemOwner(item);
    }
    this.observeItems();
    this.activeIndex = previouslyActive
      ? this.items.indexOf(previouslyActive)
      : -1;
    // The change may have hidden the active item, for example with `:first-child`.
    if (this.activeIndex !== -1) this.onItemStateChange();
    // Rows that were there before come first; a new list goes on at the same place.
    const successor = this.activeIndex >= 0 ? undefined
      : (previouslyActive && this.nearestNavigable(previousItems, previousIndex)) ?? this.nearestNavigable(assigned, previousIndex);
    // An inline menu always has a tab stop, which goes on beside a removed one.
    if (successor && this.hasStandalonePresentation) this.activeIndex = this.items.indexOf(successor);
    this.syncPresentationState();
    this.syncRegionState();
    if (this.interactionOpen) {
      if (this.activeIndex === -1) {
        // Nothing left to preserve: the active item is gone, or nothing had
        // claimed the roving focus yet.
        if (previouslyActive && successor) this.setActiveItem(successor, activeItemLostFocus);
        else if (this.submenuAnchor ? this.openingFocus?.() : this.awaitsFirstFocus(focusedBefore)) this.focusRoving(this.pendingFocus);
        else if (successor) this.setActiveItem(successor, false);
        if (
          activeItemLostFocus &&
          !successor
        ) {
          this.rehomeZeroSurvivorFocus();
        }
      } else {
        if (!previouslyActive && this.emptyListHolds(focusedBefore)) this.items[this.activeIndex]!.focus();
        else if (activeItemLostFocus && !composedContains(this, this.focusedElement())) {
          // Reordering an item moves the node, which blurs it and drops focus out
          // to <body> -- beyond reach of the list keydown handler, leaving an open
          // menu keyboard-dead. The guard keeps this from stealing focus a user
          // parked on slotted non-item content, which stays within this element.
          this.items[this.activeIndex]!.focus();
        }
      }
    }
  }

  private assignedItems(slot = this.itemsSlot!): LyraMenuItem[] {
    const rows = slot.assignedElements({ flatten: true }).filter(isLyraMenuItemElement);
    const back = this.drilldown.backRow;
    return back ? [back, ...rows] : rows;
  }

  private observeItems(): void {
    for (const item of this.items) this.acquireItemOwner(item);
    this.applyDropdownSize();
  }

  private acquireItemOwner(item: LyraMenuItem): void {
    (item as unknown as Partial<MenuItemOwned>)[menuItemOwner]?.(
      this.owningMenu
    );
  }

  private releaseItemOwner(item: LyraMenuItem): void {
    (item as unknown as Partial<MenuItemOwned>)[menuItemOwner]?.(
      null,
      this.owningMenu
    );
  }

  /** Enforces `type="radio"` exclusive choice among the items this menu owns directly (never a
   *  nested submenu's items, which belong to that submenu's own `<lr-menu>`). It reads the slot, not
   *  `this.items`: a request listener may have moved a row since the last `slotchange`. A row with a
   *  submenu is no radio now and keeps its `checked` for when the submenu goes. */
  private uncheckRadioGroupSiblings(
    item: HTMLElement,
    group: string | undefined
  ): void {
    for (const sibling of this.itemsSlot!.assignedElements({ flatten: true }).filter(isLyraMenuItemElement)) {
      if (sibling === item || sibling.type !== 'radio' || sibling.group !== group) continue;
      if (sibling.checked && !assignedSubmenu(sibling)) sibling.checked = false;
    }
  }

  /** `inert` counts alongside disabled/hidden because an inert element *refuses* focus: stepping
   *  onto one leaves `focus()` a silent no-op, so roving focus is stranded on whatever held it
   *  (or on `<body>`) and every later key press dies. An inert ancestor up to and including this
   *  menu inerts the item just as completely as the attribute on the item itself. The walk stops
   *  at this menu: an owning dropdown keeps its popup hidden/inert until it is positioned, and
   *  re-focuses the roving stop chosen here once the popup is shown. */
  private isNavigable(item: LyraMenuItem): boolean {
    return !item.interactionDisabled && isRovingTargetEnabled(item, this);
  }

  /** Whether the roving stop can move to `item`, or stay there after its state changed. Reads
   *  rendered styles, so it is not asked on every update. */
  private canTakeStop(item: LyraMenuItem, states?: RovingItemStates): boolean {
    return this.isNavigable(item) &&
      isRovingItemExposed(item, composedParentElement(item), states, {
        ariaDisabled: false,
        // A popup is hidden while it opens; only a menu in the page can be in a hidden section.
        ...(this.hasStandalonePresentation ? { items: () => this.items.filter((other) => this.isNavigable(other)) } : {}),
      });
  }

  /** The index of the first item that can take the stop, or -1; one pass reads each element once. */
  private firstStop(): number {
    const states: RovingItemStates = new Map();
    return this.items.findIndex((item) => this.canTakeStop(item, states));
  }

  /** The item of this menu that can take the stop nearest to `index` in `order`. */
  private nearestNavigable(order: readonly LyraMenuItem[], index: number): LyraMenuItem | undefined {
    const states: RovingItemStates = new Map();
    const present = new Set(this.items);
    const available = (item: LyraMenuItem): boolean => present.has(item) && this.canTakeStop(item, states);
    return nearestFirst(order, index).find(available);
  }

  /** Whether an open dropdown still waits for its first item: focus is on its trigger, its empty list
   *  or nothing, and not in a header field or elsewhere on the page. */
  private awaitsFirstFocus(focused: Element | null): boolean {
    if (isFocusLost(focused, this.ownerDocument)) return true;
    if (composedContains(this, focused)) return this.emptyListHolds(focused);
    const trigger = this.dropdownOwner?.interactionTrigger();
    return Boolean(trigger && composedContains(trigger, focused));
  }

  /** Whether the list itself has the focus, which it takes while no item can. */
  private emptyListHolds(focused: Element | null): boolean {
    return focused !== null && this.renderRoot.querySelector('[part~="list"]') === focused;
  }

  private applyDropdownSize(): void {
    if (!this.dropdownSize) return;
    for (const item of this.items) item.size = this.dropdownSize;
  }

  private itemStateChangeReconciliationPending = false;

  private onItemStateChangeEvent = (event: Event): void => {
    // This is private item-to-owner coordination. Contain it immediately so it cannot appear to
    // originate from a composite wrapper further up the tree.
    event.stopPropagation();
    if (this.itemStateChangeReconciliationPending) return;
    this.itemStateChangeReconciliationPending = true;
    queueMicrotask(() => {
      this.itemStateChangeReconciliationPending = false;
      // A menu detached in the same task has released its rows, possibly to another menu.
      if (this.isConnected) this.onItemStateChange();
    });
  };

  private focusedElement(): Element | null {
    return activeFocusFromHost(this, safeDeepActiveElement);
  }

  /** Whether `item` held focus a moment ago: it still contains focus, or focus has dropped to the
   *  document after this item last took it (see `focusedItem`). */
  private heldFocus(item: LyraMenuItem, focused: Element | null): boolean {
    if (focused === item || composedContains(item, focused)) return true;
    return (
      isFocusLost(focused, this.ownerDocument) &&
      this.focusedItem === item
    );
  }

  /** Repairs the roving stop when an active item becomes unavailable; move actual focus only
   * when that item held it, preserving outside and slotted region focus during background edits. */
  private onItemStateChange = (): void => {
    // A row that stops being navigable cannot keep its branch open, whether or not it is the
    // roving stop: the branch would stay operable beneath a parent announced as unavailable.
    const opened = this.openSubmenuItem();
    if (opened && !this.canTakeStop(opened)) void opened.closeSubmenu();
    if (
      this.activeIndex >= 0 &&
      !this.canTakeStop(this.items[this.activeIndex]!)
    ) {
      const current = this.activeIndex;
      const displaced = this.items[current]!;
      const displacedHadFocus = this.heldFocus(
        displaced,
        this.focusedElement()
      );
      if (this.focusedItem === displaced) this.focusedItem = null;
      const next = this.nearestNavigable(this.items, current);
      if (next) {
        this.setActiveItem(next, displacedHadFocus);
      } else {
        this.activeIndex = -1;
        this.applyRovingTabIndex();
        if (displacedHadFocus) this.rehomeZeroSurvivorFocus();
      }
      return;
    }
    if (this.activeIndex === -1 && this.interactionOpen) {
      this.activeIndex = this.firstStop();
      if (this.activeIndex !== -1 && this.emptyListHolds(this.focusedElement())) this.items[this.activeIndex]!.focus();
    }
    this.applyRovingTabIndex();
  };

  /** Never leave real DOM focus on a removed/inert final row. Trigger-owned menus close and return
   * focus through their public owner contract; a standalone menu falls back to its role owner. */
  private rehomeZeroSurvivorFocus(): void {
    if (this.dropdownContained && this.dropdownOwner) {
      void this.dropdownOwner.hide({ focusTrigger: true });
      return;
    }
    if (this.submenuAnchor) {
      this.closePresentation({ focusTrigger: true });
      return;
    }
    const list = this.renderRoot.querySelector<HTMLElement>('[part~="list"]');
    if (!list) return;
    list.tabIndex = -1;
    list.focus({ preventScroll: true });
  }

  private shouldRestoreFocusAfterSelection(): boolean {
    const active = this.focusedElement();
    if (!active || active === this.ownerDocument.body || active === this.ownerDocument.documentElement) {
      return true;
    }
    return composedContains(this, active);
  }

  private onOwnedItemSelect(item: HTMLElement): void {
    if (!isLyraMenuItemElement(item) || !this.items.includes(item)) return;
    if (item === this.drilldown.backRow) {
      this.closePresentation({ focusTrigger: true });
      return;
    }
    const selectEvent = this.emit('lr-select', { item }, { cancelable: true });
    if (!selectEvent.defaultPrevented && !this.dropdownStayOpenOnSelect && !stayOpenSelections.has(selectEvent)) {
      this.dismissAfterSelection(this.shouldRestoreFocusAfterSelection());
    }
  }

  private dismissAfterSelection(focusTrigger: boolean): void {
    this.closeSubmenus();
    if (this.dropdownContained) {
      if (this.dropdownOwner) void this.dropdownOwner.hide({ focusTrigger });
    } else if (this.submenuAnchor) {
      this.closePresentation({ focusTrigger });
    }
  }

  /** Flips exactly one non-disabled item's `tabIndex` to `0` (the roving
   *  target) and every other item's to `-1` -- see `<lr-menu-item>`'s doc
   *  for why this is the sole authority over that property. */
  private applyRovingTabIndex(): void {
    if (this.drilldown.covered) return;
    this.items.forEach((item, i) => {
      const next = i === this.activeIndex ? 0 : -1;
      if (item.tabIndex !== next || !item.hasAttribute('tabindex')) item.tabIndex = next;
    });
  }

  /** Moves the roving focus (and real DOM focus) to the first/last
   *  non-disabled item. A no-op when there are none. */
  private focusRoving(which: MenuFocusTarget): void {
    // Every level of a drilldown has a tab stop, also when it opens without focus.
    if (which === 'none' && (!this.drilldown.active || this.activeIndex !== -1)) return;
    const items = which === 'last' ? [...this.items].reverse() : this.items;
    const back = this.drilldown.backRow;
    // The back row is first in the list, but a level is entered for its own rows.
    const item = items.find((candidate) => candidate !== back && this.canTakeStop(candidate)) ?? back;
    if (item) this.setActiveItem(item, which !== 'none');
  }

  /** @internal The level of `row` is about to cover this one; every other submenu closes. */
  coverLevel(row: LyraMenuItem): void {
    this.setActiveItem(row, false);
  }

  /** @internal */
  uncoverLevel(): void {
    this.applyRovingTabIndex();
  }

  /** @internal Takes over the focus of a removed level: on its `row`, else on the nearest one, the next
   *  one before the previous one. */
  returnFocusNear(row: LyraMenuItem): void {
    const order = this.items;
    const index = order.indexOf(row);
    // The slot settles first: the row may only have moved.
    queueMicrotask(() => {
      const focused = this.focusedElement();
      if (!this.interactionOpen || !isFocusLost(focused, this.ownerDocument)) return;
      // A dropdown that closed meanwhile keeps its rows only until its next update.
      if (rootMenu(this)?.dropdownOwner?.open === false) return;
      const item = this.nearestNavigable(order, index) ?? this.nearestNavigable(this.items, index);
      if (item) this.setActiveItem(item);
      else this.rehomeZeroSurvivorFocus();
    });
  }

  private setActiveItem(item: LyraMenuItem, moveFocus = true): void {
    this.activeIndex = this.items.indexOf(item);
    this.applyRovingTabIndex();
    // Moving the roving highlight off a submenu parent closes what it opened: at most one submenu
    // per level is ever open, and the keyboard is the authority on which one.
    this.closeSubmenus(item);
    if (moveFocus) item.focus();
  }

  /** Closes every open submenu at this level except `keep`. */
  private closeSubmenus(keep?: LyraMenuItem): void {
    // A pending hover-intent close for a row closed here is stale; leaving it armed would make the
    // next row's close request look already scheduled.
    if (this.submenuCloseTarget && this.submenuCloseTarget !== keep) {
      this.submenuCloseTimer.cancel();
      this.submenuCloseTarget = null;
    }
    for (const item of this.items) {
      if (item !== keep && item.submenuOpen) void item.closeSubmenu();
    }
  }

  private openSubmenuItem(): LyraMenuItem | undefined {
    return this.items.find((item) => item.submenuOpen);
  }

  private clearSubmenuTimers(): void {
    this.submenuOpenTimer.cancel();
    this.submenuCloseTimer.cancel();
    this.submenuCloseTarget = null;
  }

  /**
   * The row of *this* menu the event passed through, or `undefined` for one that touched none —
   * the *last* `LyraMenuItem` before this host on the path, deliberately not the first. Pointing
   * at a row inside an open submenu passes through that submenu's own row first and only then
   * through the row that opened it here, and the latter is the answer the hover bookkeeping
   * wants: the pointer is still inside the branch that row owns.
   */
  private ownItemFromEvent(e: Event): LyraMenuItem | undefined {
    let owner: LyraMenuItem | undefined;
    for (const node of e.composedPath()) {
      if (node === this) break;
      if (isLyraMenuItemElement(node)) owner = node;
    }
    return owner;
  }

  /**
   * Whether a nested `<lr-menu>` owns this event. Events from a submenu's rows reach this menu's
   * own delegated listeners (a submenu is light-DOM content inside one of this menu's items), and
   * without this guard an Escape or Arrow key inside a submenu would drive both menus at once.
   */
  private isForeignEvent(e: Event): boolean {
    for (const node of e.composedPath()) {
      if (node === this) break;
      if (isLyraMenuElement(node)) return true;
    }
    return false;
  }

  /** Resyncs `activeIndex` (and the roving `tabindex`) to wherever real DOM
   *  focus actually lands, for any path that doesn't go through
   *  `setActiveItem()` -- e.g. a real mousedown on an item, which focuses it
   *  even while `disabled` (`tabIndex="-1"` remains mouse-focusable per
   *  spec). Without this, `activeIndex` goes stale the moment focus moves any
   *  other way, and subsequent Arrow-key navigation computes its next item
   *  from that stale position instead of from where focus actually is. A
   *  no-op for `setActiveItem()`'s own `.focus()` call, since `activeIndex`
   *  there is already set to match before focus moves. */
  private onListFocusIn = (e: FocusEvent): void => {
    const target = e.target;
    if (!isLyraMenuItemElement(target)) return;
    const index = this.items.indexOf(target);
    if (index !== -1) this.focusedItem = target;
    if (index === -1 || index === this.activeIndex || !this.isNavigable(target)) return;
    this.activeIndex = index;
    this.applyRovingTabIndex();
    // Focus landing on a different row is the same intent as an arrow key moving there: whatever
    // the row it left had open is no longer the branch the user is in. Focus moving *into* a
    // submenu is never this case -- that target is not one of this menu's own items.
    this.closeSubmenus(target);
  };

  /** Forgets `focusedItem` once focus deliberately moves away from a row. Focus moving to a
   *  definite element settles that at once. Focus dropping to nothing is decided a microtask later:
   *  by then a row being detached, hidden, inerted or disabled has become unavailable, and a row
   *  being reordered (some engines blur it on its way out) has a slot repair pending; both keep
   *  their record for that repair. */
  private onListFocusOut = (e: FocusEvent): void => {
    const item = e.target;
    if (item !== this.focusedItem || !isLyraMenuItemElement(item)) return;
    if (e.relatedTarget) {
      this.focusedItem = null;
      return;
    }
    queueMicrotask(() => {
      if (this.focusedItem !== item || !item.isConnected || !this.isNavigable(item)) return;
      if (this.itemsAssignmentPending()) return;
      this.focusedItem = null;
    });
  };

  private onSurfaceFocusIn = (): void => {
    this.holdsFocus = true;
  };

  /** Focus that moves to another element settles it at once. Focus that drops to nothing is decided a
   *  microtask later: some engines also report the removal of the focused element that way, which
   *  leaves the focus to this submenu. */
  private onSurfaceFocusOut = (e: FocusEvent): void => {
    if (e.relatedTarget) {
      this.holdsFocus = composedContains(this, e.relatedTarget as Element);
      return;
    }
    const left = e.target as Node;
    queueMicrotask(() => {
      if (this.isConnected && left.isConnected) this.holdsFocus = composedContains(this, this.focusedElement());
    });
  };

  /** Whether the default slot's items differ from the last reconciled `items`. Read from a
   *  rendered list's focusout, so the slot exists. */
  private itemsAssignmentPending(): boolean {
    const assigned = this.assignedItems();
    return assigned.length !== this.items.length || assigned.some((item, index) => item !== this.items[index]);
  }

  private onListKeyDown = (e: KeyboardEvent): void => {
    // Everything below is scoped to this menu's own level: a keydown from inside a nested submenu
    // is that submenu's to handle, and driving both menus from one keypress would move two roving
    // highlights (or close two menus) at once.
    if (this.isForeignEvent(e) || e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    const isItemTarget = isLyraMenuItemElement(e.target);
    if (e.key === 'Escape' && isItemTarget && !this.hasStandalonePresentation) {
      if (this.openSubmenuItem()) return;
      e.preventDefault();
      this.closePresentation({ focusTrigger: true });
      return;
    }
    if (!isItemTarget) return;
    const navigable = this.items.filter((item) => this.isNavigable(item));
    const current =
      this.activeIndex >= 0 ? this.items[this.activeIndex] : undefined;
    const currentNavIndex = current ? navigable.indexOf(current) : -1;
    // Activation acts on the row that has focus. Script can focus an unavailable row that the
    // roving stop rejected; a key pressed there must not activate the remembered stop instead.
    const focusedCurrent = current !== undefined && current === e.target;
    // "Into the submenu" and "back out of it" are inline-direction moves, so both swap under RTL
    // -- the physical key that opens a submenu on the right opens nothing when submenus grow to
    // the left. Everything else on this switch is block-direction or direction-free.
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowLeft':
        // The rendered direction decides, as it does for the submenu's own placement: a `dir`
        // attribute that CSS `direction` overrides must not invert the arrows. Read only here, so
        // type-ahead and vertical keys never pay for a style read.
        if (e.key === (isRtl(this) ? 'ArrowLeft' : 'ArrowRight')) {
          if (focusedCurrent && current.hasSubmenu && this.isNavigable(current)) {
            e.preventDefault();
            this.closeSubmenus(current);
            void current.openSubmenu('first');
          }
        } else if (this.submenuAnchor && !this.menubarAnchored) {
          // Only a submenu has anywhere to go back to; in a root menu this key stays untouched.
          e.preventDefault();
          this.closePresentation({ focusTrigger: true });
        }
        break;
      case 'ArrowDown':
      case 'ArrowUp':
      case 'Home':
      case 'End': {
        e.preventDefault();
        const nextIndex = resolveListMove(e, {
          count: navigable.length,
          current: currentNavIndex,
          orientation: 'vertical',
          isAvailable: (index) => this.canTakeStop(navigable[index]!),
        });
        if (nextIndex !== null) this.setActiveItem(navigable[nextIndex]!);
        break;
      }
      case 'Enter':
      case ' ':
        if (!focusedCurrent) return;
        if (e.key === 'Enter' && e.shiftKey && current.isLinkItem) return;
        // Mirrors lr-tree calling current.select() from its own delegated
        // keydown handler, rather than each row wiring its own keydown.
        e.preventDefault();
        if (isRepeatedActivationKey(e)) break;
        // A submenu parent is a disclosure, not an action: activating it opens the submenu and
        // moves into it, exactly as the into-submenu arrow key does.
        if (current.hasSubmenu) {
          this.closeSubmenus(current);
          void current.openSubmenu('first');
        } else if (current.isLinkItem) {
          // A link item's real DOM click target lives inside its shadow root, not on the roving-
          // focused host -- forward through the host's own click() (which the pointer path already
          // uses) so the anchor's native default action (navigation) runs, exactly as a mouse click
          // on the row would. select() alone never touches that inner anchor.
          current.click();
        } else current.select();
        break;
      // Tab is deliberately absent here: a private submenu surface handles it below,
      // which sees keydowns from the header/footer regions too and so can tell
      // "Tab moves within the surface" apart from "Tab leaves the surface". 'Tab'
      // is longer than one character, so the type-ahead default arm ignores it.
      default:
        if (this.typeBuffer.accepts(e)) this.typeAhead(e.key);
        return;
    }
  };

  /**
   * Pointer intent for submenus, bound to the menu surface rather than to each row: an open
   * submenu is DOM-nested inside the row that opened it, so a `pointerover` anywhere within that
   * submenu still resolves to the parent row here (see `ownItemFromEvent`) and reads as "still
   * inside this branch". That, plus the close delay being longer than the open delay, is what
   * lets the cursor cut diagonally across the rows in between without the submenu vanishing.
   *
   * Focus is deliberately never moved: the pointer opens a submenu, it does not claim the
   * keyboard.
   */
  private onPopupPointerOver = (e: PointerEvent): void => {
    // A touch press is not hover intent: the tap that follows opens or selects the row itself.
    if (!this.interactionOpen || e.pointerType === 'touch' || drillsDown(this)) return;
    const hovered = this.ownItemFromEvent(e);
    this.submenuOpenTimer.cancel();
    const opened = this.openSubmenuItem();
    if (opened && opened === hovered) {
      this.submenuCloseTimer.cancel();
      this.submenuCloseTarget = null;
    } else if (opened) {
      this.scheduleSubmenuClose(opened);
    }
    if (
      !hovered ||
      hovered === opened ||
      !hovered.hasSubmenu ||
      !this.isNavigable(hovered)
    ) {
      return;
    }
    this.submenuOpenTimer.schedule(SUBMENU_OPEN_DELAY, () => {
      // The row may have been removed, hidden or inerted while the pointer rested on it.
      if (!this.interactionOpen || !this.items.includes(hovered) || !this.isNavigable(hovered)) return;
      this.closeSubmenus(hovered);
      void hovered.openSubmenu('none');
    });
  };

  /** Leaving the popup entirely is the same intent as hovering a different row -- with one
   *  exception: crossing the gap between a popup and its own submenu fires this too, which is
   *  why it schedules rather than closes. */
  private onPopupPointerLeave = (): void => {
    this.submenuOpenTimer.cancel();
    const opened = drillsDown(this) ? undefined : this.openSubmenuItem();
    if (opened) this.scheduleSubmenuClose(opened);
  };

  private scheduleSubmenuClose(item: LyraMenuItem): void {
    // A pending close for this same row keeps its original deadline; one armed for a row that has
    // since closed is replaced, so the submenu open now always gets a close of its own.
    if (this.submenuCloseTimer.pending && this.submenuCloseTarget === item) return;
    this.submenuCloseTarget = item;
    this.submenuCloseTimer.schedule(SUBMENU_CLOSE_DELAY, () => {
      this.submenuCloseTarget = null;
      if (!item.submenuOpen) return;
      // A submenu the keyboard is inside was opened deliberately; dismissing it because the
      // pointer wandered off would strand focus on an element about to become invisible.
      if (composedContains(item, this.focusedElement())) return;
      void item.closeSubmenu();
    });
  }

  /** A submenu's single `lr-select` keeps bubbling through every ancestor. Closure waits one
   * microtask so a consumer later on that same dispatch path can veto it. A stay-open dropdown
   * menu claims the event without cancelling it, so listeners still read an honest
   * `defaultPrevented`. */
  private onNestedSelect = (e: Event): void => {
    if (e.target === this) return;
    const event = e as CustomEvent<MenuItemSelectDetail>;
    if (this.dropdownStayOpenOnSelect) stayOpenSelections.add(event);
    queueMicrotask(() => {
      if (event.defaultPrevented || stayOpenSelections.has(event) || !this.isConnected) return;
      this.dismissAfterSelection(this.shouldRestoreFocusAfterSelection());
    });
  };

  private popupPart(name: 'header' | 'list' | 'footer'): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>(`[part="${name}"]`);
  }

  /**
   * Whether a Tab/Shift+Tab keypress would move focus out of the private submenu surface
   * altogether, rather than to another focusable inside it. Its Tab sequence is
   * `[header focusables, the list, footer focusables]`, and the list contributes exactly one stop
   * -- the roving `tabindex="0"` item.
   *
   * Non-item content slotted into the *default* slot is deliberately not part of that sequence
   * from an item's point of view: Tab from an `<lr-menu-item>` closes the menu unless there is a real region to move into. Tab *from* such content is still
   * measured against its default-slot neighbors, so a legacy two-control filter row keeps
   * working -- only tabbing past the last of them now closes the menu.
   */
  private tabWouldLeavePopup(e: KeyboardEvent): boolean {
    // This handler sits on the surface that renders all three regions.
    const header = this.popupPart('header')!;
    const footer = this.popupPart('footer')!;
    const backwards = e.shiftKey;
    const active = this.focusedElement() as HTMLElement | null;
    const headerStops = collectFocusableElements(header);
    const footerStops = collectFocusableElements(footer);
    const listStops = collectFocusableElements(this.popupPart('list')!);
    const hasNeighbor = (stops: HTMLElement[]): boolean => {
      const index = stops.indexOf(active!);
      return index !== -1 && (backwards ? index > 0 : index < stops.length - 1);
    };

    const path = e.composedPath();
    if (path.includes(footer)) {
      if (hasNeighbor(footerStops)) return false;
      return backwards
        ? listStops.length === 0 && headerStops.length === 0
        : true;
    }
    if (path.includes(header)) {
      if (hasNeighbor(headerStops)) return false;
      return backwards
        ? true
        : listStops.length === 0 && footerStops.length === 0;
    }
    if (!isLyraMenuItemElement(e.target) && hasNeighbor(listStops))
      return false;
    return backwards ? headerStops.length === 0 : footerStops.length === 0;
  }

  /**
   * Bound to the private submenu surface rather than `[part='list']` so it also sees keydowns from the
   * `header`/`footer` regions, which sit outside the `role="menu"` list.
   *
   * Escape from those regions closes the submenu. Escape bubbling up from inside the list stays
   * with `onListKeyDown`, which can distinguish this submenu from an inline root menu.
   */
  private onPopupKeyDown = (e: KeyboardEvent): void => {
    // A key a header/footer control already handled (an inner select closing its own popup),
    // a modified chord or an IME composition belongs to someone else.
    if (shouldIgnoreNavigationKey(e)) return;
    const listEl = this.popupPart('list');
    if (e.key === 'Escape') {
      if (this.isForeignEvent(e)) return;
      if (this.openSubmenuItem()) return;
      if (listEl && e.composedPath().includes(listEl)) return;
      if (this.hasStandalonePresentation) return;
      e.preventDefault();
      this.closePresentation({ focusTrigger: true });
      return;
    }
    // No preventDefault for Tab, in either branch -- the browser's own default
    // navigation is left to proceed untouched; only the private submenu closes, and only when Tab
    // is actually leaving its surface. A nested submenu decides first: while it stays open, Tab
    // moved within it and this level stays open too.
    if (e.key !== 'Tab') return;
    if (this.isForeignEvent(e) && this.openSubmenuItem()) return;
    if (this.tabWouldLeavePopup(e)) this.closePresentation();
  };

  /** Standard WAI-ARIA APG menu-button type-ahead: moves the roving focus to
   *  the next non-disabled item whose text content starts with the
   *  accumulated buffer, cycling from just after the currently active item
   *  -- mirrors `<lr-select>`'s identical listbox type-ahead. */
  private typeAhead(char: string): void {
    this.typeBuffer.add(char, this.effectiveLocale);

    const navigable = this.items.filter((item) => this.isNavigable(item));
    if (!navigable.length) return;
    const current =
      this.activeIndex >= 0 ? this.items[this.activeIndex] : undefined;
    const currentIndex = current ? navigable.indexOf(current) : -1;
    const match = this.typeBuffer.match(
      navigable,
      currentIndex,
      (item) => item.getTextLabel(),
      this.effectiveLocale,
      (item) => this.canTakeStop(item),
      this.typeAheadLabels,
    );
    if (match !== null) this.setActiveItem(navigable[match]!);
  }

  /** Discards the buffer and any armed reset. */
  private resetTypeAhead(): void {
    this.typeBuffer.clear();
  }

  /** Resolves `label`'s effective text: a host-level `aria-label` attribute wins first,
   *  then an explicit menu
   *  `label`, then a containing dropdown's label. With none of those supplied, it routes through
   *  `this.localize()` so a locale/`.strings` override applies without requiring `label` itself
   *  to be set. */
  private get effectiveLabel(): string {
    const hostLabel = hostAriaLabel(this);
    if (hostLabel !== null) return hostLabel;
    if (this.label != null) return this.label;
    if (this.dropdownLabel !== undefined) return this.dropdownLabel;
    return this.localize('menuLabel');
  }

  /** `bindPointerOver` is false inside a submenu surface, which already listens for the pointer
   *  around the whole panel; binding the list too would run each handler twice per crossing. */
  private renderContents(bindPointerOver = true): TemplateResult {
    return html`<div part="header"
        ><slot name="header" @slotchange=${this.onRegionSlotChange}></slot
      ></div
      ><div
        part="list"
        id=${this.listId}
        role=${this.drilldown.covered ? nothing : 'menu'}
        aria-label=${this.drilldown.covered ? nothing : this.effectiveLabel}
        @keydown=${this.onListKeyDown}
        @focusin=${this.onListFocusIn}
        @pointerover=${bindPointerOver ? this.onPopupPointerOver : nothing}
        @pointerleave=${bindPointerOver ? this.onPopupPointerLeave : nothing}
        @focusout=${this.onListFocusOut}
        @lr-menu-item-state-change=${this.onItemStateChangeEvent}
        @lr-select=${this.onNestedSelect}
        >${this.drilldown.renderBack((label) => this.localize('menuBack', undefined, { label }), this.effectiveLabel)}<slot @slotchange=${this.onItemsSlotChange}></slot
      ></div
      ><div part="footer"
        ><slot name="footer" @slotchange=${this.onRegionSlotChange}></slot
      ></div>`;
  }

  override render(): TemplateResult {
    if (!this.submenuAnchor) return this.renderContents();
    return html`
      <div
        class=${`submenu-surface${this.drilldown.active ? ' drill' : ''}${this.presentationOpen ? ' open' : ''}`}
        ?hidden=${this.presentationHidden}
        @keydown=${this.onPopupKeyDown}
        @focusin=${this.onSurfaceFocusIn}
        @focusout=${this.onSurfaceFocusOut}
        @pointerover=${this.onPopupPointerOver}
        @pointerleave=${this.onPopupPointerLeave}
      >
        ${this.renderContents(false)}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-menu': LyraMenu;
  }
}
