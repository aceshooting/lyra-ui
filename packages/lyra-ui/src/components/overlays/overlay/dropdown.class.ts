import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import {
  blankNumberConverter,
  declaredDefaultConverter,
  optionalLiteralSetConverter,
} from '../../../internal/converters.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import {
  resolveOverlayAccessibleTrigger,
  resolveOverlayInteractionTrigger,
} from '../../../internal/overlay-shared.js';
import { html, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import type { Placement } from '@floating-ui/dom';
import type { PlaceStrategy, PlaceSync } from '../../../internal/positioner.js';
import { collectInitialSlotAssignment, futureSlotElements } from '../../../internal/initial-slot-collection.js';
import { tag } from '../../../internal/prefix.js';
import { isConnectedOf, ownerDocumentOf } from '../../../internal/safe-dom-read.js';
import { requiredSizeConverter, type LyraSize } from '../../../internal/variants.js';
import type { MenuFocusTarget } from '../../../internal/menu-shared.js';
import type { LyraMenu, MenuItemSelectDetail } from '../../layout/menu/menu.class.js';
import {
  LyraPopover,
  type LyraPopoverEventMap,
  type LyraPopoverTrigger,
  type LyraPopupRole,
} from './popover.class.js';
import { styles } from './dropdown.styles.js';

export type { PlaceStrategy, PlaceSync };

const menuTag = unsafeStatic(tag('menu'));
const DROPDOWN_SIZE = requiredSizeConverter;
const DROPDOWN_SYNC = optionalLiteralSetConverter<PlaceSync>(['width', 'height', 'both']);

export interface LyraDropdownEventMap extends LyraPopoverEventMap {
  'lr-select': CustomEvent<MenuItemSelectDetail>;
}

interface ConsumerMenuSnapshot {
  dropdownOwner: LyraMenu['dropdownOwner'];
  dropdownContained: boolean;
  dropdownRendersMenuRole: boolean;
  dropdownStayOpenOnSelect: boolean;
  dropdownSize: LyraMenu['dropdownSize'];
  dropdownLabel: LyraMenu['dropdownLabel'];
  dropdownOpen: boolean;
}

/**
 * `<lr-dropdown>` — a trigger-owned action menu. The public host remains the Popover-style
 * trigger/positioning shell, but that shell is semantic-neutral: a contained `<lr-menu>` is the
 * sole role/name owner and supplies roving focus, type-ahead, nested submenu intent, selection,
 * and focus return for mapped dropdown items. A consumer-supplied `<lr-menu>` in the default slot
 * becomes that contained engine instead of being wrapped in a second menu, preserving its own
 * header/list/footer regions and naming precedence. The menu list scrolls within the popup's
 * height limit while the positioning shell lets nested submenus receive pointer input outside it.
 * Motion resolves through
 * `dropdown.show`/`dropdown.hide` in the public animation registry without changing the inherited
 * Popover lifecycle. ArrowDown and ArrowUp open the menu and focus its first or last enabled item
 * whether the trigger is slotted or resolved through `for`, unless `trigger` is `manual`.
 *
 * @customElement lr-dropdown
 * @slot trigger - The interactive element that toggles the dropdown.
 * @slot - `<lr-dropdown-item>`/`<lr-menu-item>` rows, or one consumer-supplied `<lr-menu>`.
 * @event lr-show - The dropdown is about to open. Cancelable.
 * @event lr-after-show - The dropdown is open and its transition has finished.
 * @event lr-hide - The dropdown is about to close. Conditionally cancelable: not while it is disabled.
 * @event lr-after-hide - The dropdown is closed and its transition has finished.
 * @event lr-select - A menu item was activated. `detail: { item }`. Cancelable; preventing the
 *   event keeps the dropdown and any selected submenu open.
 * @method show - `show(): Promise<void>` — opens unless disabled and resolves after
 *   `lr-after-show`.
 * @method hide - `hide(options?): Promise<void>` — closes, returns focus by default, and resolves
 *   after `lr-after-hide`.
 * @method reposition - Immediately recomputes the popup position.
 * @method focusOnTrigger - Focuses the consumer-supplied trigger.
 * @method getMenu - Returns the currently contained menu engine.
 * @method getPopupRect - `getPopupRect(): DOMRect | null` — inherited from `<lr-popover>`; returns
 *   the bounding rectangle of the visible positioned popup surface, or `null` while closed, hidden,
 *   or before initial placement.
 * @csspart trigger - The trigger wrapper.
 * @csspart base - Web Awesome compatibility name on the positioned popup.
 * @csspart base__popup - Shoelace compatibility name on the positioned popup.
 * @csspart panel - Shoelace compatibility name on the positioned popup.
 * @csspart popup-popup - Exported popup alias on the positioned popup.
 * @csspart arrow - The arrow element, rendered unless `without-arrow` is set. Its part name also carries the resolved side (`arrow-top`, `arrow-bottom`, `arrow-left`,
 *   `arrow-right`), so `::part(arrow arrow-top)` can style one side.
 * @csspart popup-arrow - Exported alias on the arrow, on the same node.
 * @csspart menu - The generated menu engine. A supplied `lr-menu` does not get this part: style it directly.
 * @cssprop [--show-duration=var(--lr-transition-fast)] - Opening transition duration.
 * @cssprop [--hide-duration=var(--lr-transition-fast)] - Closing transition duration.
 * @cssprop [--max-width=var(--lr-overlay-max-inline-size,var(--lr-size-20rem))] - Maximum inline
 *   size inherited from the popover surface.
 * @cssprop [--arrow-size=var(--lr-overlay-arrow-size,var(--lr-size-0-375rem))] - Arrow half-width
 *   inherited from the popover surface.
 * @cssprop --lr-overlay-max-inline-size - Maximum inline size of the popup.
 * @cssprop [--lr-overlay-inline-size=auto] - Assertive inline size of the popup, inherited from the
 *   popover surface; also honoured by a `top-layer` popup.
 * @cssprop [--lr-overlay-min-inline-size=0px] - Minimum inline size of the popup, inherited from the
 *   popover surface and capped by the available viewport space.
 * @cssprop --lr-overlay-content-padding - Inherited from the popover surface but inert here: use
 *   `--lr-dropdown-padding` for popup padding and `--lr-menu-padding` for menu list spacing.
 * @cssprop [--lr-dropdown-padding=var(--lr-space-xs)] - Inner padding around the contained menu.
 * @cssprop [--lr-menu-padding=var(--lr-space-xs)] - Menu spacing: padding of the contained
 *   `lr-menu` list, inside the popup's padding.
 * @cssprop --lr-overlay-arrow-size - Retained Lyra arrow-size fallback.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface fill,
 *   inherited from the popover surface.
 * @cssprop [--lr-overlay-color=inherit] - Shared floating-surface text colour, inherited from the
 *   popover surface.
 * @cssprop [--lr-overlay-border=var(--lr-color-border-subtle)] - Shared floating-surface edge
 *   colour, inherited from the popover surface.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius,
 *   inherited from the popover surface.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of an anchored,
 *   positioner-placed overlay, inherited from the popover surface.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for
 *   {@link positioningStrategy}/`hoist`, inherited from the popover surface. An explicit
 *   `positioning-strategy`/`hoist` on the instance always wins over it. Inside `lr-virtual-list`
 *   rows (so `lr-thread-list` row actions) and `lr-flow-canvas` nodes an unset value resolves
 *   `fixed`, and a trapped `fixed` menu opens at full size in the browser top layer where the
 *   native Popover API exists.
 * @status stable
 * @since 4.0.0
 */
export class LyraDropdown extends LyraPopover<LyraDropdownEventMap> {
  static override styles = [LyraPopover.styles, styles];
  /** Dropdowns sit flush against their trigger by default; generic popovers retain eight pixels.
   *  While the arrow is shown the distance is measured to its tip, so the default arrow touches the
   *  trigger rather than covering it. A blank or removed attribute keeps this flush default rather
   *  than the popover's. */
  // numeric-guard-exempt: the inherited popover positioning applies finiteNumber() with this default.
  @property({ converter: blankNumberConverter(0) })
  override distance = 0;

  /** Action menus retain their mapped below-trigger placement. */
  @property({ reflect: true, converter: declaredDefaultConverter('bottom-start') })
  override placement: Placement = 'bottom-start';

  /** Density propagated to directly owned mapped items.
   * @default 'm' */
  @property({ reflect: true, converter: DROPDOWN_SIZE })
  size: LyraSize = 'm';

  /** Keeps the menu open after a selection unless the selected branch closes independently. */
  @property({ type: Boolean, attribute: 'stay-open-on-select', reflect: true })
  stayOpenOnSelect = false;

  /**
   * Retained boolean alias of {@link positioningStrategy}: `hoist` is exactly
   * `positioningStrategy === 'fixed'`, and writing either spelling updates the other so the two
   * attributes can never disagree in the DOM. It is the established name here (and Shoelace's own
   * spelling on `sl-dropdown`), so it keeps working indefinitely; prefer `positioning-strategy` in
   * new code, which reads the same on every anchored surface in the library.
   * @default false
   */
  @property({ type: Boolean, reflect: true })
  get hoist(): boolean {
    return this.positioningStrategy === 'fixed';
  }
  set hoist(next: boolean) {
    this.positioningStrategy = next ? 'fixed' : 'absolute';
  }

  /** Copies the trigger's width, height, or both onto the popup. */
  @property({ reflect: true, converter: DROPDOWN_SYNC })
  sync?: PlaceSync;

  /** Optional element that counts as inside for light-dismiss handling. Property-only. */
  @property({ attribute: false }) containingElement?: HTMLElement;

  @state() private consumerMenu?: LyraMenu;
  private consumerMenuSnapshot?: ConsumerMenuSnapshot;
  // Holds the default slot in either `renderPopupContent()` branch for initial menu adoption.
  @query('slot:not([name])') private contentSlot?: HTMLSlotElement;

  constructor() {
    super();
    this.popupRole = 'menu';
  }

  /** Dropdown semantics are invariant: the trigger announces a menu and the contained menu owns
   * that role/name. The inherited Popover write surface is narrowed to `menu`; any other runtime
   * or authored value normalizes back to `menu` instead of changing the outer positioning shell.
   * @default 'menu' */
  @property({ attribute: 'popup-role' })
  override get popupRole(): 'menu' {
    return 'menu';
  }
  override set popupRole(_next: LyraPopupRole) {
    if (super.popupRole !== 'menu') super.popupRole = 'menu';
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (name === 'popup-role' && newValue !== null && newValue !== 'menu') {
      this.setAttribute('popup-role', 'menu');
      return;
    }
    super.attributeChangedCallback(name, oldValue, newValue);
  }

  protected override get defaultDistance(): number {
    return 0;
  }

  /** A menu always keeps its trigger ARIA, so the popover-only `hover-card` preview mode does not
   *  apply: on a dropdown that keyword opens like `hover focus` and keeps the menu semantics. */
  protected override get isHoverCard(): boolean {
    return false;
  }
  protected override opensOn(keyword: LyraPopoverTrigger): boolean {
    if (super.isHoverCard) return keyword === 'hover' || keyword === 'focus';
    return super.opensOn(keyword);
  }

  /** Action menus stay in their containing block unless the consumer opts out, which is both this
   *  component's shipped default and the one its mirrored `hoist=false` has always meant. */
  protected override get defaultPositioningStrategy(): PlaceStrategy {
    return 'absolute';
  }


  protected override get positioningSync(): PlaceSync | undefined {
    return this.sync;
  }

  protected override get animationNamespace(): string {
    return 'dropdown';
  }

  /** The positioned wrapper is presentation-only; the contained menu owns role and name. */
  protected override get popupSurfaceRole(): undefined {
    return undefined;
  }

  protected override animationDurationProperties(showing: boolean): readonly string[] {
    return [showing ? '--show-duration' : '--hide-duration', '--lr-transition-fast'];
  }

  protected override get popupPartNames(): string {
    const parts = ['popup', 'dialog', 'popup-popup', 'base', 'base__popup', 'panel'];
    return parts.join(' ');
  }

  protected override get arrowPartNames(): string {
    return 'arrow popup-arrow';
  }

  protected override isInsideLightDismissBoundary(path: EventTarget[]): boolean {
    return super.isInsideLightDismissBoundary(path) || Boolean(this.containingElement && path.includes(this.containingElement));
  }

  protected override onPopupPositioned(): void {
    const focusBefore = activeFocusFromHost(this);
    super.onPopupPositioned();
    // Same rule as the base class's autofocus: a surface a hover or keyboard-focus interaction
    // opened must not pull the caret into its menu.
    if (this.openedByInteraction) return;
    // An authored [autofocus] control (a filter field in a consumer menu's header) that the base
    // class just focused wins over the menu's active item.
    if (activeFocusFromHost(this) !== focusBefore) return;
    const menu = this.menuEngine;
    if (!menu?.dropdownOpen) return;
    // The contained engine establishes the correct roving tabindex synchronously while the outer
    // popup is still waiting for Floating UI. Firefox and WebKit reject focus in that hidden
    // interval, so retry the one item the engine already selected once the popup is focusable.
    const slot = menu.shadowRoot?.querySelector<HTMLSlotElement>('slot:not([name])');
    const activeItem = slot
      ?.assignedElements({ flatten: true })
      .find((element) => (element as HTMLElement).tabIndex === 0) as HTMLElement | undefined;
    activeItem?.focus();
  }

  private get menuEngine(): LyraMenu | undefined {
    return this.consumerMenu ??
      (this.renderRoot?.querySelector('[part~="menu"]') as LyraMenu | null) ??
      undefined;
  }

  private configureMenu(menu: LyraMenu | undefined): void {
    if (!this.isConnected || !menu) return;
    if (menu === this.consumerMenu && !this.consumerMenuSnapshot) {
      this.consumerMenuSnapshot = {
        dropdownOwner: menu.dropdownOwner,
        dropdownContained: menu.dropdownContained,
        dropdownRendersMenuRole: menu.dropdownRendersMenuRole,
        dropdownStayOpenOnSelect: menu.dropdownStayOpenOnSelect,
        dropdownSize: menu.dropdownSize,
        dropdownLabel: menu.dropdownLabel,
        dropdownOpen: menu.dropdownOpen,
      };
    }
    menu.dropdownOwner = this;
    menu.dropdownContained = true;
    menu.dropdownRendersMenuRole = true;
    menu.dropdownStayOpenOnSelect = this.stayOpenOnSelect;
    menu.dropdownSize = this.size;
    menu.dropdownLabel = this.effectivePopupLabel;
    menu.dropdownOpen = this.open;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Both menu shapes reset transient open state while detached. Popover deliberately preserves
    // its own `open` value across a drag/drop reparent, so rejoin the contained controller to that
    // state even when reconnecting did not schedule a Lit update of its own. The first connection
    // is collected from firstUpdated().
    if (!this.hasUpdated) return;
    void this.updateComplete.then(() => {
      if (this.contentSlot) this.collectConsumerMenuFromSlot(this.contentSlot);
    });
  }

  /** Releases the current consumer menu. Adopting it ran configureMenu() while connected, which
   *  recorded the menu's own state, so a snapshot always exists here. */
  private releaseConsumerMenu(menu: LyraMenu | undefined): void {
    if (!menu) return;
    // Close while the engine is still structurally contained. Releasing containment first would
    // reinterpret this owner teardown as a standalone, cancelable menu dismissal.
    const snapshot = this.consumerMenuSnapshot!;
    menu.dropdownOpen = false;
    menu.dropdownOwner = snapshot.dropdownOwner;
    menu.dropdownContained = snapshot.dropdownContained;
    menu.dropdownRendersMenuRole = snapshot.dropdownRendersMenuRole;
    menu.dropdownStayOpenOnSelect = snapshot.dropdownStayOpenOnSelect;
    menu.dropdownSize = snapshot.dropdownSize;
    menu.dropdownLabel = snapshot.dropdownLabel;
    menu.dropdownOpen = snapshot.dropdownOpen;
    this.consumerMenuSnapshot = undefined;
  }

  private onContentSlotChange = (event: Event): void => {
    this.collectConsumerMenuFromSlot(event.currentTarget as HTMLSlotElement);
  };

  /**
   * Reads the default slot's currently assigned elements and adopts a consumer-supplied
   * `<lr-menu>` among them (rather than wrapping mapped rows in a second, generated one) --
   * wired as the `slotchange` handler for later mutations and called from `firstUpdated()` for
   * initial assignment. A repeated menu falls through the identity guard and only re-runs the
   * harmless `configureMenu()` resync.
   */
  private collectConsumerMenuFromSlot(slot: HTMLSlotElement): void {
    // Queued notifications can outlive a connection or a rendered slot branch. Reconnecting
    // collects the current assignment; detached or obsolete slots must not replace its owner.
    if (!this.isConnected || slot !== this.contentSlot) return;
    const next = slot
      .assignedElements({ flatten: true })
      .find((element) => element.localName === tag('menu')) as LyraMenu | undefined;
    if (next !== this.consumerMenu) {
      this.releaseConsumerMenu(this.consumerMenu);
      this.consumerMenu = next;
    }
    this.configureMenu(next ?? this.menuEngine);
  }

  protected override onTriggerKeyDown(event: KeyboardEvent): void {
    if (this.isManualTrigger || this.disabled || this.open || event.defaultPrevented || shouldIgnoreNavigationKey(event) || event.shiftKey) return;
    let focus: MenuFocusTarget | undefined;
    if (event.key === 'ArrowDown') focus = 'first';
    else if (event.key === 'ArrowUp') focus = 'last';
    if (!focus) return;
    event.preventDefault();
    const menu = this.menuEngine;
    this.configureMenu(menu);
    // A menu whose definition has not arrived cannot take the focus, but the dropdown can open.
    if (typeof menu?.focusContained === 'function') menu.focusContained(focus);
    else void this.show();
  }

  /** Re-run positioning after an imperative anchor/layout change. */
  reposition(): void {
    this.positionPopup();
  }

  /** @internal The slotted trigger, else a connected `forElement`, else the `for` target. */
  interactionTrigger(): HTMLElement | null | undefined {
    const slotted = this.renderRoot
      ?.querySelector<HTMLSlotElement>('slot[name="trigger"]')
      ?.assignedElements({ flatten: true })[0] as HTMLElement | undefined;
    const { forElement } = this;
    const external = forElement && isConnectedOf(forElement) && ownerDocumentOf(forElement) === this.ownerDocument
      ? forElement
      : undefined;
    return resolveOverlayInteractionTrigger(this, undefined, slotted ?? external, this.for);
  }

  /** Focus the interaction owner -- the slotted trigger, else a connected `forElement`, else the
   *  `for` target -- at its focusable control, so a wrapper around a button focuses the button. */
  focusOnTrigger(options?: FocusOptions): void {
    const trigger = this.interactionTrigger();
    if (trigger) resolveOverlayAccessibleTrigger(trigger).focus(options);
  }

  /** Return the active generated or consumer-supplied menu engine. */
  getMenu(): LyraMenu | null {
    return this.menuEngine ?? null;
  }

  protected override willUpdate(changed: PropertyValues): void {
    this.seedFirstRenderState(() => {
      const menu = futureSlotElements(this).find((element) => element.localName === tag('menu')) as LyraMenu | undefined;
      // configureMenu() records a menu's own state only while connected; reconnecting adopts it.
      if (!this.isConnected || !menu || this.consumerMenu) return;
      this.consumerMenu = menu;
      this.configureMenu(menu);
    });
    super.willUpdate(changed);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Re-resolve every update so inherited locale/.strings and host aria-label changes reach a
    // consumer-supplied menu even when no dropdown-owned property changed in that cycle.
    this.configureMenu(this.menuEngine);
    if (this.open && changed.has('sync')) this.reposition();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Adopt a consumer menu already present at connect to avoid wrapping it in a generated menu.
    // Defer the reactive consumerMenu write to avoid Lit's post-update warning; duplicate delivery
    // is guarded by collectConsumerMenuFromSlot().
    const slot = this.contentSlot;
    queueMicrotask(() => {
      collectInitialSlotAssignment(slot, (s) => this.collectConsumerMenuFromSlot(s));
    });
  }

  protected override teardownOnDisconnect(): void {
    this.releaseConsumerMenu(this.consumerMenu);
    this.consumerMenu = undefined;
    super.teardownOnDisconnect();
  }

  protected override renderPopupContent(): TemplateResult {
    if (this.consumerMenu) {
      return html`<slot @slotchange=${this.onContentSlotChange}></slot>`;
    }
    return staticHtml`<${menuTag}
        part="menu"
        .strings=${this.strings}
        .dropdownOwner=${this}
        .dropdownContained=${true}
        .dropdownRendersMenuRole=${true}
        .dropdownStayOpenOnSelect=${this.stayOpenOnSelect}
        .dropdownSize=${this.size}
        .dropdownLabel=${this.effectivePopupLabel}
        .dropdownOpen=${this.open}
        ><slot @slotchange=${this.onContentSlotChange}></slot
      ></${menuTag}>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-dropdown': LyraDropdown; } }
