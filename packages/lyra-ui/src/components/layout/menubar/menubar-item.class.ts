import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { composedAccessibilityText, isHostLayoutRendered } from '../../../internal/accessibility-visibility.js';
import { collectInitialSlotAssignment } from '../../../internal/initial-slot-collection.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { ownRegistry } from '../../../internal/definition-registry.js';
import { tag } from '../../../internal/prefix.js';
import {
  submenuPanelController,
  syncOwnedAriaLabel,
  type MenuFocusTarget,
  type OwnedAriaLabel,
  type SubmenuPanel,
} from '../../../internal/menu-shared.js';
import { menubarItemOwner, type MenubarItemOwner } from './menubar-shared.js';
import { styles } from './menubar-item.styles.js';

export interface LyraMenubarItemEventMap {
  'lr-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
}

/**
 * A menu title or plain action in an application menubar. Its host owns menuitem semantics;
 * the visual label is inert and an optional slotted menu opens below the title. Use a native
 * click listener for menu-less actions. Disabled items suppress activation, including click(),
 * although capture listeners on ancestors can still observe a dispatched click.
 *
 * @event lr-show - The assigned menu opened.
 * @event lr-hide - The assigned menu closed.
 * @customElement lr-menubar-item
 * @slot - Visual label. Its text names the item unless an author supplies an accessible name.
 * @slot menu - Exactly one lr-menu. The first menu is used; other assigned elements are ignored.
 * @csspart base - Visual title row.
 * @csspart label - Ellipsized label wrapper.
 * @cssprop [--lr-menubar-item-hover-color=var(--lr-color-text)] - Text color of a hovered, focused or open title.
 * @cssprop [--lr-menubar-item-active-color=var(--lr-color-text)] - Text color of a pressed title.
 * @cssprop [--lr-menubar-item-hover-bg=var(--lr-color-brand-quiet)] - Hover, focus-visible and open fill.
 * @cssprop [--lr-menubar-item-active-bg=color-mix(in oklab, var(--lr-menubar-item-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed fill.
 * @status stable
 * @since 21.0.0
 */
export class LyraMenubarItem extends LyraElement<LyraMenubarItemEventMap> {
  static override styles = [LyraElement.styles, styles];

  /** Prevents focus traversal and activation. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  @state() private attached = false;
  @state() private expanded = false;
  private panel: SubmenuPanel | null = null;
  private owner: MenubarItemOwner | null = null;
  private generation = 0;
  private inertGeneration = 0;
  // An empty delivery is a custom-element upgrade or a settled visibility recheck, which can change
  // the label without a record of its own.
  private readonly labelTextObserver = new AccessibleTextController(this, [], (records) => {
    if (records.length === 0 || records.some(record => !this.panel || !this.panel.contains(record.target) ||
      (record.target === this.panel && record.type === 'attributes'))) this.syncLabel();
  }, ['label', 'slot'], true, true);
  private label = '';
  private readonly ownedName: OwnedAriaLabel = { owns: false, value: null };
  private panelName: OwnedAriaLabel = { owns: false, value: null };
  private pendingFocusout?: () => void;
  /** Extra `menu` slot elements this item hid, with the `hidden` attribute value to restore, so
   *  `hidden="until-found"` survives. */
  private ignoredElements = new Map<HTMLElement, string | null>();
  /** Whether this item is writing its own computed `aria-label`; see `attributeChangedCallback`. */
  private writingComputedName = false;

  constructor() {
    super();
    this.addEventListener('click', event => {
      if (this.disabled) { event.preventDefault(); event.stopImmediatePropagation(); }
    }, { capture: true });
    this.addEventListener('mousedown', event => { if (this.disabled) event.preventDefault(); });
  }

  /** @internal */
  get hasMenu(): boolean { return this.attached; }
  /** Whether the assigned menu is open. */
  get menuOpen(): boolean { return this.expanded; }
  /** @internal */
  get menuElement(): HTMLElement | null { return this.panel; }
  /** @internal */
  get textLabel(): string { return this.label; }

  /** @internal Releases only the requesting owner's lease after reparenting. */
  [menubarItemOwner](owner: MenubarItemOwner | null, expectedOwner?: MenubarItemOwner): void {
    if (owner === null && expectedOwner && this.owner !== expectedOwner) return;
    this.owner = owner;
  }

  override click(): void { if (!this.disabled) super.click(); }

  /** @internal A browser dropping focus during removal can send the same focusout as blur(). */
  override blur(): void {
    this.owner?.itemWillBlur(this);
    super.blur();
  }

  override attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
    // The computed name lives on the host role and never feeds the template, so writing it needs
    // no reactive update. An author's aria-label still invalidates, and the menu follows it.
    if (name === 'aria-label' && this.writingComputedName) return;
    super.attributeChangedCallback(name, oldValue, value);
    if (name === 'aria-label' && oldValue !== value && this.panel) this.syncPanelName();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.tabIndex !== 0) this.tabIndex = -1;
    this.syncLabel(false);
    if (this.hasUpdated) {
      const generation = ++this.generation;
      void this.updateComplete.then(() => {
        if (this.isConnected && generation === this.generation) { this.syncMenu(); this.syncLabel(); }
      });
    }
  }

  override disconnectedCallback(): void {
    this.owner?.itemDisconnected(this);
    ++this.generation;
    ++this.inertGeneration;
    this.cancelPendingFocusout();
    if (this.panel && this.attached) this.panel[submenuPanelController].detach(this);
    this.expanded = false;
    this.attached = false;
    this.setInert(true);
    this.restoreIgnoredElements();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.labelTextObserver.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated) {
      // Static SSR leaves the label slot unfenced so the host menuitem has an accessible name;
      // reconcile to the presentation fence once hydration finishes.
      this.seedFirstRenderState(() => {
        this.requestUpdate();
      });
    }
    this.setAttribute('role', 'menuitem');
    this.setAttribute('aria-disabled', String(this.disabled));
    // Before the expanded state is written: disabling an open title closes its menu.
    if (changed.has('disabled')) {
      if (this.disabled) void this.closeMenu();
      this.owner?.itemStateChanged(this);
      // The owner has moved focus to a navigable successor if there is one. Otherwise (no
      // successor, or no menubar at all) a disabled title must not keep the tab stop or focus.
      if (this.disabled) {
        this.tabIndex = -1;
        if (activeFocusFromHost(this) === this) this.blur();
      }
    }
    if (this.hasMenu) {
      this.setAttribute('aria-haspopup', 'menu');
      this.setAttribute('aria-expanded', String(this.expanded));
    } else {
      this.removeAttribute('aria-haspopup'); this.removeAttribute('aria-expanded');
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    queueMicrotask(() => {
      if (!this.isConnected) return;
      collectInitialSlotAssignment(this.renderRoot.querySelector<HTMLSlotElement>('slot[name="menu"]'), () => this.syncMenu());
      this.syncLabel();
    });
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const previous = changed.get('expanded');
    if (this.isConnected && typeof previous === 'boolean' && this.expanded !== previous) {
      this.emit(this.expanded ? 'lr-show' : 'lr-hide', null);
    }
  }

  /** @internal Opens the assigned panel, with stale asynchronous completions discarded. */
  async openMenu(focus: MenuFocusTarget): Promise<void> {
    const panel = this.panel; const generation = this.generation;
    if (!panel || !this.attached || this.disabled || !this.isConnected) return;
    ++this.inertGeneration;
    this.cancelPendingFocusout();
    this.setInert(false);
    await panel[submenuPanelController].show(focus);
    if (!this.isConnected || this.panel !== panel || generation !== this.generation) return;
    await panel.updateComplete;
    if (!this.isConnected || this.panel !== panel || generation !== this.generation) return;
    this.expanded = panel[submenuPanelController].open;
    await this.updateComplete;
  }

  /** @internal Closes the panel while preserving native Tab order during its exit transition. */
  async closeMenu(): Promise<void> {
    const panel = this.panel; const generation = this.generation;
    if (!panel || !this.attached) return;
    const hidden = panel[submenuPanelController].hide();
    this.deferInert();
    await hidden;
    if (!this.isConnected || this.panel !== panel || generation !== this.generation) return;
    this.expanded = panel[submenuPanelController].open;
    await this.updateComplete;
  }

  private cancelPendingFocusout(): void {
    this.pendingFocusout?.();
    this.pendingFocusout = undefined;
  }

  private setInert(value: boolean): void {
    const wrapper = this.renderRoot?.querySelector<HTMLElement>('.menu');
    if (wrapper) wrapper.inert = value;
  }

  private deferInert(): void {
    this.cancelPendingFocusout();
    const generation = ++this.inertGeneration;
    const panel = this.panel;
    const active = activeFocusFromHost(this);
    if (!panel || !active || !composedContains(panel, active)) { this.setInert(true); return; }
    const leave = (event: FocusEvent): void => {
      if (isHtmlElement(event.relatedTarget) && composedContains(panel, event.relatedTarget)) return;
      // A newer close, open or panel swap owns the pending listener now.
      if (generation !== this.inertGeneration) return;
      this.cancelPendingFocusout();
      if (!this.expanded) this.setInert(true);
    };
    panel.addEventListener('focusout', leave);
    this.pendingFocusout = () => panel.removeEventListener('focusout', leave);
  }

  private onPanelState = (open: boolean): void => {
    this.expanded = open;
    if (!open) this.deferInert();
    this.owner?.menuStateChanged(this, open);
  };

  /** Settles a close whose focus left without a `focusout`: removing the focused menu item during
   *  the exit transition drops focus to the document silently. */
  private onPanelHidden = (): void => {
    if (this.expanded) return;
    ++this.inertGeneration;
    this.cancelPendingFocusout();
    this.setInert(true);
  };

  private restoreIgnoredElements(): void {
    for (const [element, hidden] of this.ignoredElements) {
      if (hidden === null) element.removeAttribute('hidden');
      else element.setAttribute('hidden', hidden);
    }
    this.ignoredElements.clear();
  }

  private syncMenu = (): void => {
    if (!this.isConnected) return;
    // Every caller runs after the first render, which created the slot.
    const slot = this.renderRoot.querySelector<HTMLSlotElement>('slot[name="menu"]')!;
    const assigned = slot.assignedElements({ flatten: true });
    const candidate = assigned.find(element => element.localName === tag('menu')) as SubmenuPanel | undefined;
    this.restoreIgnoredElements();
    for (const element of assigned) {
      if (isHtmlElement(element) && element !== candidate) {
        this.ignoredElements.set(element, attributeOf(element, 'hidden')); element.hidden = true;
      }
    }
    if (candidate === this.panel && this.attached) { this.syncPanelName(); return; }
    const previous = this.panel;
    const generation = ++this.generation;
    if (previous && this.attached) previous[submenuPanelController].detach(this);
    this.attached = false;
    this.panel = null;
    this.expanded = false;
    this.panelName = { owns: false, value: null };
    // A panel that leaves while it closes reports nothing more, so focus it still held must not
    // keep a listener on it.
    ++this.inertGeneration;
    this.cancelPendingFocusout();
    this.setInert(true);
    if (candidate && !(submenuPanelController in candidate)) {
      const pending: Element = candidate;
      // The menu upgrades with its own registry. A definition that leaves it without a controller, as
      // one of another library copy does, must not be retried: that would never end.
      void ownRegistry(pending)?.whenDefined(pending.localName).then(() => {
        if (this.isConnected && generation === this.generation && submenuPanelController in pending) this.syncMenu();
      });
    } else if (candidate) {
      this.panel = candidate;
      candidate[submenuPanelController].attach(this, this.onPanelState, { menubar: true, onHidden: this.onPanelHidden });
      this.attached = true;
      this.syncPanelName();
    }
    this.owner?.itemStateChanged(this);
  };

  /** The panel repeats the title's name: the text its `aria-labelledby` references, then a
   *  non-blank `aria-label`, then the visible label. Only referenced text counts as the first
   *  source; a dangling reference never reads this item's own rendered content, which includes the
   *  open menu. */
  private syncPanelName(): void {
    const referenced = this.hasAttribute('aria-labelledby')
      ? composedAccessibilityText(this, { shouldPrune: element => element.getRootNode() === this.renderRoot })
        .replace(/\s+/g, ' ').trim()
      : '';
    const name = referenced || this.getAttribute('aria-label')?.trim() || this.label;
    if (this.panel) syncOwnedAriaLabel(this.panel, name, this.panelName,
      this.panel.hasAttribute('label') || this.panel.hasAttribute('aria-labelledby'));
  }

  private syncLabel = (requireRendered = true): void => {
    const slot = this.renderRoot?.querySelector<HTMLSlotElement>('slot:not([name])');
    // Not flattened: a wrapper's forwarding slot can itself be hidden.
    const nodes = slot?.assignedNodes() ?? Array.from(this.childNodes).filter(node =>
      node.nodeType !== 1 || !attributeOf(node, 'slot'));
    this.label = composedAccessibilityText(nodes, {
      // Only while this item renders: an unrendered ancestor outside it would otherwise empty an
      // element-wrapped label for good. Author exclusions still prune.
      ancestorBoundary: this, requireRendered: requireRendered && isHostLayoutRendered(this), ignoreInheritedVisibility: true,
      isSubtreeExcluded: (element, excluded) => excluded &&
        !(element.getRootNode() === this.renderRoot && element.matches('[part="label"][aria-hidden="true"][inert]')),
    }).replace(/\s+/g, ' ').trim();
    this.writingComputedName = true;
    try {
      syncOwnedAriaLabel(this, this.label, this.ownedName, this.hasAttribute('aria-labelledby'));
    } finally {
      this.writingComputedName = false;
    }
    this.syncPanelName();
  };

  override render(): TemplateResult {
    const fenceLabel = !this.renderSlotPresence(false);
    return html`<span part="base"><span part="label" aria-hidden=${fenceLabel ? 'true' : nothing} ?inert=${fenceLabel}><slot @slotchange=${() => this.syncLabel()}></slot></span></span><span class="menu" ?hidden=${!this.attached} inert><slot name="menu" @slotchange=${this.syncMenu}></slot></span>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-menubar-item': LyraMenubarItem;
  }
}
