import type { PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { LyraMenuItem, type LyraMenuItemEventMap } from './menu-item.class.js';
import type { MenuFocusTarget } from '../../../internal/menu-shared.js';

export interface LyraDropdownItemEventMap extends LyraMenuItemEventMap {
  focus: FocusEvent;
  blur: FocusEvent;
}

/**
 * `<lr-dropdown-item>` — the Web Awesome-compatible name for a menu item.
 * It is intentionally a subclass of `<lr-menu-item>`, so it participates in
 * the same roving focus, checkbox, radio, selection, and menu event contracts — and
 * in the same `size` ladder, including the `small`/`medium`/`large` spellings.
 * It also inherits `<lr-menu-item>`'s `href`/`target`/`rel`/`download` link-item support, mirroring
 * `wa-dropdown-item`'s identical navigation surface — see that class's doc.
 *
 * @customElement lr-dropdown-item
 * @slot - The item's visual label content. Its flattened subtree is inert and hidden from assistive
 *   technology; its accessible text names the host menu item.
 * @slot start - Canonical decorative leading content (icon or prefix). Its flattened subtree is
 *   inert and hidden from assistive technology.
 * @slot icon - Optional decorative leading icon alias. Its flattened subtree is inert and hidden
 *   from assistive technology.
 * @slot prefix - Shoelace-compatible decorative alias for leading content. Its flattened subtree is
 *   inert and hidden from assistive technology.
 * @slot details - Decorative WA-compatible secondary detail text. Its flattened subtree is inert and
 *   hidden from assistive technology.
 * @slot end - Canonical decorative trailing content. Its flattened subtree is inert and hidden from
 *   assistive technology.
 * @slot suffix - Shoelace-compatible decorative trailing content alias. Its flattened subtree is
 *   inert and hidden from assistive technology.
 * @slot submenu - A nested `<lr-menu>` or direct mapped dropdown items that open beside this row.
 * @event lr-menu-item-change-request - Cancelable proposal shared with `<lr-menu-item>`: a
 * `type="checkbox"` dropdown item was activated, or an unchecked `type="radio"` one was.
 * `detail: { value, checked }` carries the item's `value` and the proposed next `checked` value;
 * prevent it to keep the current `checked` value.
 * @event focus - Native, non-bubbling, composed, non-cancelable `FocusEvent` emitted by the
 * focusable host when it gains focus.
 * @event blur - Native, non-bubbling, composed, non-cancelable `FocusEvent` emitted by the
 * focusable host when it loses focus.
 * @attr {boolean} submenuopen - Normalized Web Awesome compatibility alias for `submenu-open`;
 *   both spellings reflect the live submenu state and changing either spelling controls it.
 * @csspart base - The visual item row.
 * @csspart checkmark - WA-compatible checkbox glyph.
 * @csspart checked-icon - Shoelace-compatible checkbox-glyph wrapper.
 * @csspart start - Canonical leading content wrapper (`start`, `icon`, `prefix` slots).
 * @csspart icon - Leading icon wrapper alias (`part="start icon"`).
 * @csspart prefix - Shoelace-compatible leading-content wrapper.
 * @csspart label - Label wrapper.
 * @csspart details - WA-compatible detail wrapper.
 * @csspart end - Canonical trailing content wrapper (`end`, `suffix` slots).
 * @csspart suffix - Shoelace-compatible trailing-content wrapper alias (`part="end suffix"`).
 * @csspart spinner - Loading spinner.
 * @csspart spinner-base - Second name for the loading spinner node.
 * @csspart submenu-icon - Submenu chevron wrapper.
 * @csspart submenu - Submenu panel/wrapper.
 * @cssstate active - The item has focus, so it is the menu's current item.
 * @cssstate checked - The item is `checked`.
 * @cssstate disabled - The item is `disabled`.
 * @cssstate has-submenu - Content is assigned to the `submenu` slot.
 * @cssstate link - `href` resolves to a safe link, so the item renders as an anchor.
 * @cssstate submenu-open - The item's submenu is open.
 * @cssprop --lr-overlay-surface - Shared floating-surface fill. Advertised here because this tag
 *   shares a stylesheet directory with `lr-menu`, whose surface reads it; a dropdown item is a row
 *   inside that surface and paints no surface of its own, so setting it here changes nothing.
 * @cssprop --lr-overlay-border - Shared floating-surface edge colour, with the same deliberate
 *   exclusion as `--lr-overlay-surface` above.
 * @cssprop --lr-overlay-radius - Shared floating-surface corner radius, with the same deliberate
 *   exclusion. The row's own corners come from `--lr-menu-item-radius`.
 * @method openSubmenu - Opens the submenu and resolves after its open state settles.
 * @method closeSubmenu - Closes the submenu and resolves after its closed state settles.
 * @status stable
 * @since 4.0.0
 */
export class LyraDropdownItem extends LyraMenuItem {
  static override get observedAttributes(): string[] {
    // Web Awesome publishes the mixed-case `submenuOpen` spelling. HTML lowercases authored
    // attribute names before custom-element observation, while Lyra keeps kebab-case canonical.
    return [...new Set([...super.observedAttributes, 'submenuopen'])];
  }

  private readonly itemInternals = attachInternalsSafely(this);
  private pendingAuthoredOpen = false;
  private authoredOpenRequestPending = false;
  private syncingSubmenuAttributes = false;

  private syncSubmenuAttributes(open: boolean): void {
    if (this.syncingSubmenuAttributes) return;
    this.syncingSubmenuAttributes = true;
    try {
      if (this.hasAttribute('submenu-open') !== open) this.toggleAttribute('submenu-open', open);
      if (this.hasAttribute('submenuopen') !== open) this.toggleAttribute('submenuopen', open);
    } finally {
      this.syncingSubmenuAttributes = false;
    }
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null
  ): void {
    const isSubmenuAttr = name === 'submenuopen' || name === 'submenu-open';
    const isActiveSubmenuRequest =
      isSubmenuAttr && !this.syncingSubmenuAttributes && oldValue !== newValue;
    const requestedOpen = newValue !== null;
    if (isActiveSubmenuRequest) {
      this.authoredOpenRequestPending =
        requestedOpen && !this.interactionDisabled;
    }
    super.attributeChangedCallback(name, oldValue, newValue);
    if (!isActiveSubmenuRequest) return;
    if (requestedOpen && this.interactionDisabled) {
      this.syncSubmenuAttributes(false);
      return;
    }
    if (name === 'submenuopen') this.submenuOpen = requestedOpen;
    this.syncSubmenuAttributes(requestedOpen);
    if (requestedOpen && this.submenuOpen) this.authoredOpenRequestPending = false;
  }

  /** Whether the submenu is currently open. Assigning it, or changing the reflected
   * `submenu-open` attribute, drives the same panel as `openSubmenu()` / `closeSubmenu()` without
   * moving focus. The normalized upstream `submenuopen` attribute is a permanent, bidirectionally
   * synchronized compatibility alias: changing either spelling controls the state, while every
   * internal dismissal clears both so a stale alias cannot reopen the panel. An open request made
   * before submenu content is connected, by property or by either attribute, waits for it; one
   * made while the item is `disabled` or `loading` is dropped, like those methods.
   * @default false */
  @property({ type: Boolean, reflect: true, attribute: 'submenu-open' })
  override get submenuOpen(): boolean {
    return super.submenuOpen;
  }
  override set submenuOpen(next: boolean) {
    if (this.syncingSubmenuAttributes) return;
    const normalized = Boolean(next);
    if (normalized === super.submenuOpen) {
      if (!normalized) {
        this.authoredOpenRequestPending = false;
        this.syncSubmenuAttributes(false);
      }
      return;
    }
    if (normalized) {
      // Retained (and reflected) until the submenu content connects, exactly like the attribute
      // forms; `updated()` applies it once the panel exists.
      if (!this.interactionDisabled && !this.hasSubmenu) {
        this.authoredOpenRequestPending = true;
        this.syncSubmenuAttributes(true);
      }
      void super.openSubmenu('none');
    } else {
      this.authoredOpenRequestPending = false;
      void super.closeSubmenu();
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    // The superclass owns the canonical reflection. Fence its attribute write so it cannot be
    // mistaken for a fresh authored request, then mirror the requested/actual state to both names.
    this.syncingSubmenuAttributes = true;
    try {
      super.willUpdate(changed);
    } finally {
      this.syncingSubmenuAttributes = false;
    }
    // A disabled or loading item cannot open its submenu, so a retained request is dropped rather
    // than reflected as open or replayed once the item is enabled. `update()` mirrors the result.
    if (this.submenuOpen || this.interactionDisabled) this.authoredOpenRequestPending = false;
  }

  protected override update(changed: PropertyValues): void {
    // Lit performs `reflect: true` writes inside update(), after willUpdate(). Keep that second
    // internal canonical write behind the same fence, then restore a not-yet-applied authored open
    // request or mirror the live panel state before updated() decides whether to queue it.
    this.syncingSubmenuAttributes = true;
    try {
      super.update(changed);
    } finally {
      this.syncingSubmenuAttributes = false;
    }
    this.syncSubmenuAttributes(
      this.submenuOpen || this.authoredOpenRequestPending
    );
  }

  constructor() {
    super();
    this.addEventListener('focus', () => setCustomState(this.itemInternals, 'active', true));
    this.addEventListener('blur', () => setCustomState(this.itemInternals, 'active', false));
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Only a checkable row reports its value; a normal row and a submenu parent ignore `checked`,
    // exactly as their missing `aria-checked` does.
    setCustomState(
      this.itemInternals,
      'checked',
      (this.type === 'checkbox' || this.type === 'radio') && !this.hasSubmenu && this.checked
    );
    setCustomState(this.itemInternals, 'disabled', this.disabled);
    setCustomState(this.itemInternals, 'has-submenu', this.hasSubmenu);
    setCustomState(this.itemInternals, 'link', this.isLinkItem);
    setCustomState(this.itemInternals, 'submenu-open', this.submenuOpen);
    // Attribute callbacks can run before slotted submenu content has connected. Retain either
    // authored spelling as the requested state and apply it once the panel exists.
    if (
      this.hasSubmenu &&
      !this.submenuOpen &&
      !this.interactionDisabled &&
      !this.pendingAuthoredOpen &&
      (this.hasAttribute('submenu-open') || this.hasAttribute('submenuopen'))
    ) {
      this.pendingAuthoredOpen = true;
      queueMicrotask(() => {
        this.pendingAuthoredOpen = false;
        if (
          this.isConnected &&
          this.hasSubmenu &&
          !this.submenuOpen &&
          !this.interactionDisabled &&
          (this.hasAttribute('submenu-open') ||
            this.hasAttribute('submenuopen'))
        ) {
          void this.openSubmenu('none').finally(() => {
            this.authoredOpenRequestPending = false;
            this.syncSubmenuAttributes(this.submenuOpen);
          });
        } else {
          this.authoredOpenRequestPending = false;
          this.syncSubmenuAttributes(this.submenuOpen);
        }
      });
    }
  }

  override disconnectedCallback(): void {
    this.authoredOpenRequestPending = false;
    setCustomState(this.itemInternals, 'active', false);
    setCustomState(this.itemInternals, 'submenu-open', false);
    super.disconnectedCallback();
    // Open submenu state is transient. Clear both reflections now so even a synchronous reparent
    // cannot present the normalized alias as a fresh request on reconnect.
    this.syncSubmenuAttributes(false);
  }

  /** Opens the submenu and resolves after the panel state and render settle. The optional focus
   * target preserves Lyra's existing menu-controller vocabulary while the no-argument call is the
   * mapped Web Awesome contract. */
  override async openSubmenu(focus: MenuFocusTarget = 'first'): Promise<void> {
    await super.openSubmenu(focus);
  }

  /** Closes the submenu and resolves after the panel state and render settle. */
  override async closeSubmenu(): Promise<void> {
    this.authoredOpenRequestPending = false;
    await super.closeSubmenu();
    this.syncSubmenuAttributes(this.submenuOpen);
  }

  /** @internal Adds the mapped `spinner-base` name. */
  protected override get spinnerParts(): string {
    return 'spinner spinner-base';
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-dropdown-item': LyraDropdownItem;
  }
}
