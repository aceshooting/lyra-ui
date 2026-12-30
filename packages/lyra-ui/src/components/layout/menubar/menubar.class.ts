import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { foldSearchText } from '../../../internal/search-haystack.js';
import { TypeAheadBuffer, type TypeAheadMemo } from '../../../internal/type-ahead-buffer.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { isRovingItemExposed } from '../../../internal/accessibility-exposure.js';
import { isRovingTargetEnabled, resolveListMove } from '../../../internal/list-navigation.js';
import {
  isRepeatedActivationKey,
  shouldIgnoreNavigationKey,
} from '../../../internal/key-guards.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import {
  activateNonmodalOverlay,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { activeFocusFromHost, composedParentElement } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraFrame, LyraSize } from '../../../internal/variants.js';
import { LYRA_SIZE_VALUES } from '../../../internal/variant-values.js';
import { literalSetConverter, optionalStringConverter } from '../../../internal/converters.js';
import { isRtl } from '../../../internal/rtl.js';
import type { MenuItemSelectDetail } from '../menu/menu.class.js';
import type { MenuFocusTarget } from '../../../internal/menu-shared.js';
import type { LyraMenubarItem } from './menubar-item.class.js';
import { menubarItemOwner, type MenubarItemOwner } from './menubar-shared.js';
import { styles } from './menubar.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_menuLabel } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const MENUBAR_SIZE = literalSetConverter<LyraSize>(LYRA_SIZE_VALUES, 'm');
const MENUBAR_FRAME = literalSetConverter<LyraFrame>(['card', 'plain'], 'card');

export interface LyraMenubarEventMap {
  'lr-select': CustomEvent<MenuItemSelectDetail>;
}

/**
 * Horizontal application menubar with roving focus, RTL-aware arrow navigation, typeahead and
 * hover switching. An expanded menu follows the focused title; action items close it. Titles
 * wrap at narrow widths. Each title supplies its own lr-menu with all existing menu behaviors.
 *
 * @customElement lr-menubar
 * @slot - lr-menubar-item elements only; other content is invalid inside the menubar role.
 * @csspart base - The horizontal, wrapping menubar container.
 * @event {CustomEvent<MenuItemSelectDetail>} lr-select - Cancelable selection bubbling from the owning menu. Prevent default to keep it open.
 * @cssprop [--lr-menubar-gap=var(--lr-space-xs)] - Gap between titles, and between wrapped rows.
 * @cssprop [--lr-menubar-padding=var(--lr-form-control-padding-block)] - Padding of the bar.
 * @cssprop [--lr-menubar-bg=var(--lr-color-surface)] - Background of the card frame.
 * @cssprop [--lr-menubar-border=var(--lr-border-width-thin) solid var(--lr-color-border-subtle)] - Border of the card frame.
 * @cssprop [--lr-menubar-radius=var(--lr-radius)] - Corner radius of the bar.
 * @cssprop [--lr-menubar-shadow=var(--lr-shadow-xs)] - Shadow of the card frame.
 * @cssprop --lr-menu-min-inline-size - Inherited minimum width of every slotted menu.
 * @cssprop --lr-menu-max-inline-size - Inherited maximum width of every slotted menu.
 * @status stable
 * @since 21.0.0
 */
export class LyraMenubar extends LyraElement<LyraMenubarEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    menuLabel: LYRA_DEFAULT_menuLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  static override styles = [LyraElement.styles, sizes, styles];
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part~="base"]'),
  );

  /** Accessible name; a host aria-label takes precedence, including an explicit empty value. A
   *  blank or whitespace-only string is treated as unset and uses the localized "Menu". */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Accessible name taking precedence over the label fallback. A host `aria-label` attribute
   *  outranks this property, so an empty value empties the name only while no attribute is set. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /**
   * Shows every menu this bar opens, nested submenus included, in the browser top layer wherever
   * the native Popover API exists, so it paints above every page layer whatever the stacking
   * contexts around it. Use it inside a fixed or sticky header with its own `z-index` that a
   * higher sibling surface would otherwise cover. Menus are placed with the `fixed` strategy
   * while set; no DOM node moves. Applies the next time a menu opens. Same contract as
   * `<lr-navigation-menu>`'s `top-layer`.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Shared control size inherited by every title. Unsupported values, and removing the
   *  attribute, normalize to `'m'`.
   * @default 'm' */
  @property({ reflect: true, converter: MENUBAR_SIZE }) size: LyraSize = 'm';
  /** Card chrome or a transparent frame with identical geometry. Unsupported values, and removing
   *  the attribute, normalize to `'card'`.
   * @default 'card' */
  @property({ reflect: true, converter: MENUBAR_FRAME }) frame: LyraFrame = 'card';

  private items: LyraMenubarItem[] = [];
  private activeIndex = -1;
  private expandedItem: LyraMenubarItem | null = null;
  private lastExpandedItem: LyraMenubarItem | null = null;
  private collapsing = false;
  private overlayHandle?: OverlayHandle;
  private readonly itemObserver = new OwnedMutationObserver(this, () => this.syncItemState());
  // Accent-insensitive, matching the menus the titles open.
  private readonly typeBuffer = new TypeAheadBuffer(this, foldSearchText);
  private readonly typeAheadLabels: TypeAheadMemo = new WeakMap();
  private focusedItem: LyraMenubarItem | null = null;
  // Only detaching the focused title can require focus repair on a surviving title.
  private detachedTitle: HTMLElement | null = null;
  private readonly owner: MenubarItemOwner = {
    itemDisconnected: item => { if (item === this.focusedItem) this.detachedTitle = item; },
    itemWillBlur: item => {
      const focused = this.focusedItem;
      if (focused === item && activeFocusFromHost(this) === item && this.canHoldStop(focused)) this.focusedItem = null;
    },
    menuStateChanged: (item, open) => this.menuStateChanged(item as LyraMenubarItem, open),
    itemStateChanged: () => this.syncItemState(),
  };

  constructor() {
    super();
    // The accessor-backed defaults still reflect.
    this.requestUpdate('size', undefined);
    this.requestUpdate('frame', undefined);
    this.addEventListener('keydown', this.onKeyDown);
    this.addEventListener('click', this.onClick);
    this.addEventListener('pointerover', this.onPointerOver);
    this.addEventListener('focusin', event => {
      const item = this.items.find(candidate => candidate === event.target);
      if (item && this.isNavigable(item)) { this.focusedItem = item; this.setActive(item); }
    });
    this.addEventListener('focusout', this.onFocusOut);
  }

  /** Forgets `focusedItem` once focus leaves the menubar from a title that is still available, so
   *  a later background removal cannot pull focus back from wherever the user went. Focus dropping
   *  to nothing is decided a microtask later, by which time a title being detached, hidden,
   *  inerted or disabled has become unavailable and keeps its record for the repair. */
  private onFocusOut = (event: FocusEvent): void => {
    const item = this.focusedItem;
    if (!item) return;
    const next = event.relatedTarget;
    if (isHtmlElement(next) && composedContains(this, next)) return;
    if (next) { this.focusedItem = null; return; }
    queueMicrotask(() => {
      if (this.focusedItem !== item || !item.isConnected || !this.isNavigable(item)) return;
      if (item !== this.detachedTitle && !composedContains(this, activeFocusFromHost(this))) this.focusedItem = null;
    });
  };

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      for (const item of this.items) item[menubarItemOwner](this.owner);
      this.observeItems();
      queueMicrotask(() => { if (this.isConnected) { this.syncItems(); this.syncItemState(); } });
    }
  }

  override disconnectedCallback(): void {
    this.collapse();
    this.typeBuffer.clear();
    this.itemObserver.clear();
    for (const item of this.items) item[menubarItemOwner](null, this.owner);
    this.focusedItem = null;
    this.detachedTitle = null;
    this.lastExpandedItem = null;
    super.disconnectedCallback();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    queueMicrotask(() => {
      if (this.isConnected) collectInitialSlotAssignment(this.renderRoot.querySelector<HTMLSlotElement>('slot'), this.syncItems);
    });
  }

  private isNavigable(item: LyraMenubarItem): boolean {
    return isRovingTargetEnabled(item);
  }

  /** Whether a title may hold the bar's one tab stop, judged by its own state only. A hidden or
   *  inert ancestor makes every title unreachable alike, and nothing re-syncs the stop when that
   *  ancestor is shown again, so judging by it would leave the bar with no stop at all. */
  private canHoldStop(item: LyraMenubarItem): boolean {
    const enabled = (candidate: LyraMenubarItem): boolean => isRovingTargetEnabled(candidate, candidate);
    return enabled(item) &&
      isRovingItemExposed(item, composedParentElement(item), undefined, { ariaDisabled: false, items: () => this.items.filter(enabled) });
  }

  private observeItems(): void {
    this.itemObserver.clear();
    for (const item of this.items) this.itemObserver.observe(item, {
      attributes: true, attributeFilter: ['disabled', 'hidden', 'aria-hidden', 'inert', 'class', 'style'],
    });
  }

  private syncItems = (): void => {
    // Runs after the first render (a slotchange, or a microtask queued once rendered).
    const slot = this.renderRoot.querySelector<HTMLSlotElement>('slot')!;
    const assigned = slot.assignedElements({ flatten: true }).filter(
      (element): element is LyraMenubarItem => element.localName === tag('menubar-item'),
    );
    const previous = this.items[this.activeIndex];
    const moved = previous === this.detachedTitle;
    this.detachedTitle = null;
    if (!moved && assigned.length === this.items.length && assigned.every((item, index) => item === this.items[index])) return;
    const oldIndex = this.activeIndex;
    const focused = previous ? activeFocusFromHost(this) : null;
    const assignedItems = new Set(assigned);
    for (const item of this.items) if (!assignedItems.has(item)) item[menubarItemOwner](null, this.owner);
    this.items = assigned;
    for (const item of this.items) item[menubarItemOwner](this.owner);
    this.observeItems();
    if (previous && assignedItems.has(previous) && this.canHoldStop(previous)) {
      this.setActive(previous, moved && this.lostFocus(previous, focused));
    } else this.rehome(oldIndex, !!previous && this.heldFocus(previous, focused));
    if (this.lastExpandedItem && !assignedItems.has(this.lastExpandedItem)) this.lastExpandedItem = null;
    if (this.expandedItem && !assignedItems.has(this.expandedItem)) this.collapse();
  };

  private rehome(index: number, focus: boolean): void {
    const successor = this.items.find((item, current) => current >= Math.max(0, index) && this.canHoldStop(item)) ??
      this.items.slice(0, Math.max(0, index)).reverse().find(item => this.canHoldStop(item));
    if (successor) { this.setActive(successor, focus); return; }
    this.activeIndex = -1;
    for (const item of this.items) item.tabIndex = -1;
    if (!focus) return;
    // Nothing navigable remains: focus must not stay on a title that no longer takes part.
    this.focusedItem = null;
    const active = activeFocusFromHost(this);
    if (isHtmlElement(active) && composedContains(this, active)) active.blur();
  }

  private lostFocus(item: LyraMenubarItem, focused: Element | null): boolean {
    return this.focusedItem === item && (!focused || focused === this.ownerDocument.body);
  }

  private heldFocus(item: LyraMenubarItem, focused = activeFocusFromHost(this)): boolean {
    return composedContains(item, focused) || this.lostFocus(item, focused);
  }

  private syncItemState(): void {
    const active = this.items[this.activeIndex];
    if (!active || !this.canHoldStop(active)) {
      this.rehome(this.activeIndex, !!active && this.heldFocus(active));
    }
    if (this.expandedItem && (!this.canHoldStop(this.expandedItem) || !this.expandedItem.hasMenu)) this.collapse();
  }

  private setActive(item: LyraMenubarItem, focus = false): void {
    if (!this.canHoldStop(item)) return;
    this.activeIndex = this.items.indexOf(item);
    for (const candidate of this.items) {
      const next = candidate === item ? 0 : -1;
      if (candidate.tabIndex !== next || !candidate.hasAttribute('tabindex')) candidate.tabIndex = next;
    }
    if (focus) { this.focusedItem = item; item.focus({ preventScroll: true }); }
  }

  private focusDocument?: Document;

  private registerOverlay(): void {
    if (this.overlayHandle) return;
    this.overlayHandle = activateNonmodalOverlay({
      host: this, panel: () => this, preferredInitialFocus: () => this.expandedItem,
      onEscape: () => this.collapse(),
      // Tab inside the open menu is that menu's to judge: it closes itself (collapsing the bar)
      // when Tab leaves its surface, and stays open while Tab moves between its header, list and
      // footer.
      onTab: () => {
        const menu = this.expandedItem?.menuElement;
        const active = activeFocusFromHost(this);
        if (menu && active && composedContains(menu, active)) return;
        this.collapse();
      },
      restoreFocusTo: () => {
        if (this.collapsing) {
          const active = activeFocusFromHost(this);
          if (
            isHtmlElement(active) &&
            active !== this.ownerDocument.body &&
            active !== this.ownerDocument.documentElement
          ) {
            return active;
          }
        }
        const item = this.expandedItem ?? this.lastExpandedItem;
        return item?.isConnected && item.ownerDocument === this.ownerDocument ? item : null;
      },
    });
    this.focusDocument = this.ownerDocument;
    this.focusDocument.addEventListener('focusin', this.onDocumentFocus, true);
  }

  private open(item: LyraMenubarItem, focus: MenuFocusTarget): void {
    this.claimMenu(item);
    void item.openMenu(focus);
  }

  private claimMenu(item: LyraMenubarItem): void {
    const previous = this.expandedItem;
    // Publish the successor before closing the previous menu so its callback cannot collapse it.
    this.expandedItem = item;
    this.lastExpandedItem = item;
    if (previous && previous !== item) void previous.closeMenu();
    this.registerOverlay();
  }

  private collapse(): void {
    const item = this.expandedItem;
    this.expandedItem = null;
    this.focusDocument?.removeEventListener('focusin', this.onDocumentFocus, true);
    this.focusDocument = undefined;
    const handle = this.overlayHandle; this.overlayHandle = undefined;
    this.collapsing = true;
    try {
      handle?.deactivate();
    } finally {
      this.collapsing = false;
    }
    if (item) void item.closeMenu();
  }

  private menuStateChanged(item: LyraMenubarItem, open: boolean): void {
    if (!this.items.includes(item)) return;
    if (open && item !== this.expandedItem) this.claimMenu(item);
    else if (!open && item === this.expandedItem) this.collapse();
  }

  private onDocumentFocus = (): void => {
    const active = activeFocusFromHost(this);
    if (!active || !composedContains(this, active)) { this.focusedItem = null; this.collapse(); }
  };

  private eventItem(event: Event): { item: LyraMenubarItem; inMenu: boolean } | undefined {
    const path = event.composedPath();
    const item = path.find(target => this.items.includes(target as LyraMenubarItem)) as LyraMenubarItem | undefined;
    if (!item || !this.isNavigable(item)) return;
    const preceding = path.slice(0, path.indexOf(item));
    return { item, inMenu: preceding.some(node => isHtmlElement(node) && node.localName === tag('menu')) };
  }

  private onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented) return;
    const found = this.eventItem(event); if (!found || found.inMenu) return;
    const { item } = found; this.setActive(item, true);
    if (!item.hasMenu) { if (this.expandedItem) this.collapse(); return; }
    if (this.expandedItem === item) this.collapse();
    else if (this.isNavigable(item)) this.open(item, 'none');
    else if (this.expandedItem) this.collapse();
  };

  private onPointerOver = (event: PointerEvent): void => {
    if (!this.expandedItem || event.pointerType === 'touch') return;
    const found = this.eventItem(event);
    if (found && !found.inMenu && found.item.hasMenu && found.item !== this.expandedItem) this.move(found.item);
  };

  private move(item: LyraMenubarItem): void {
    this.setActive(item, true);
    if (!this.expandedItem) return;
    if (item.hasMenu && this.isNavigable(item)) this.open(item, 'none');
    else this.collapse();
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnoreNavigationKey(event)) return;
    const found = this.eventItem(event); if (!found) return;
    const { item, inMenu } = found;
    if (inMenu) {
      if (!isHtmlElement(event.target) || ![tag('menu-item'), tag('dropdown-item')].includes(event.target.localName)) return;
      // The focused menu leaf owns this navigation surface; only controls inside it own the key.
      if (keyEventOwnedByInnerControl(event, { container: event.target })) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    } else if (event.target !== item || keyEventOwnedByInnerControl(event, { container: item })) return;
    const available = (candidate: LyraMenubarItem) => this.isNavigable(candidate) && this.canHoldStop(candidate);
    const index = this.items.indexOf(item);
    let next: LyraMenubarItem | undefined;
    const nextIndex = resolveListMove(event, {
      count: this.items.length,
      current: index,
      orientation: 'horizontal',
      isAvailable: (candidate) => available(this.items[candidate]!),
      // The titles lay out in the rendered direction, which a `dir` attribute alone may not set.
      // Only the inline arrows need it, so other keys never pay for the style read.
      direction: event.key === 'ArrowLeft' || event.key === 'ArrowRight'
        ? (isRtl(this) ? 'rtl' : 'ltr')
        : this.effectiveDirection,
    });
    if (nextIndex !== null) next = this.items[nextIndex];
    else if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      const openWithArrow = event.key === 'ArrowDown' || event.key === 'ArrowUp';
      if (!item.hasMenu && openWithArrow) return;
      event.preventDefault();
      if (isRepeatedActivationKey(event) && !openWithArrow) return;
      if (item.hasMenu) this.open(item, event.key === 'ArrowUp' ? 'last' : 'first');
      else item.click();
      return;
    } else if (this.typeBuffer.accepts(event)) {
      this.typeBuffer.add(event.key, this.effectiveLocale);
      const match = this.typeBuffer.match(
        this.items,
        index,
        (candidate) => candidate.textLabel,
        this.effectiveLocale,
        available,
        this.typeAheadLabels,
      );
      if (match !== null) next = this.items[match];
    }
    if (next) { event.preventDefault(); this.move(next); }
  };

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.lastExpandedItem = null;
    this.hostDescription.adopted();
  }

  override render(): TemplateResult {
    // An explicitly empty name stays empty; the property's empty value applies only while no host
    // attribute, which outranks it, is present.
    const empty = hostAriaLabel(this) === '' || (!this.hasAttribute('aria-label') && this.accessibleLabel === '');
    return html`<div part="base" data-lr-glass-surface=${this.frame === 'plain' ? nothing : ''} role="menubar" aria-label=${empty ? '' : resolveAccessibleName(this, this.label, this.localize('menuLabel'))}><slot @slotchange=${this.syncItems}></slot></div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-menubar': LyraMenubar;
  }
}
