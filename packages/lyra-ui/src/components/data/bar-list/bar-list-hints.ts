import { nextId } from '../../../internal/a11y.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { acquireAriaDescription, type AriaDescriptionLease } from '../../../internal/aria-controls.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { collectComposedFocusTargets } from '../../../internal/focus-navigation.js';
import { activateNonmodalOverlay, type OverlayHandle } from '../../../internal/nonmodal-overlay-manager.js';

/** Interaction and description ownership for rows with tooltip hints. */
export class BarListHints {
  private hovered?: HTMLElement;
  private keyboard?: HTMLElement;
  private visible?: HTMLElement;
  private overlay?: OverlayHandle;
  private description?: { anchor: HTMLElement; proxy: HTMLElement; lease: AriaDescriptionLease };

  constructor(private readonly host: HTMLElement) {}

  private panel(anchor: HTMLElement): HTMLElement | null {
    return anchor.querySelector('[role="tooltip"]');
  }

  private clearDescription(): void {
    this.description?.lease.release();
    this.description?.proxy.remove();
    this.description = undefined;
  }

  private paint(): void {
    const next = this.hovered ?? this.keyboard;
    if (this.visible === next) return;
    if (this.visible) {
      const previous = this.panel(this.visible);
      if (previous) previous.hidden = true;
    }
    this.overlay?.deactivate({ restoreFocus: false });
    this.overlay = undefined;
    this.visible = next;
    const panel = next && this.panel(next);
    if (!panel) return;
    panel.hidden = false;
    this.overlay = activateNonmodalOverlay({
      host: this.host, panel: () => panel, restoreFocusTo: null,
      onEscape: () => {
        this.hovered = undefined;
        this.keyboard = undefined;
        this.paint();
      },
    });
  }

  hover(anchor: HTMLElement, entered: boolean): void {
    if (entered) this.hovered = anchor;
    else if (this.hovered === anchor) this.hovered = undefined;
    this.paint();
  }

  focus(anchor: HTMLElement, target: Element | null, keyboard: boolean): void {
    this.clearDescription();
    if (isHtmlElement(target) && target !== anchor.firstElementChild) {
      // The focused slotted control cannot resolve the panel's shadow-private ID.
      const proxy = this.host.ownerDocument.createElement('span');
      proxy.hidden = true;
      proxy.id = nextId('bar-list-hint');
      proxy.textContent = this.panel(anchor)?.textContent ?? '';
      this.host.append(proxy);
      this.description = { anchor, proxy, lease: acquireAriaDescription(target, [proxy]) };
    }
    this.keyboard = keyboard ? anchor : undefined;
    this.paint();
  }

  focusIn(anchor: HTMLElement, event: FocusEvent): void {
    this.focus(anchor, deepActiveElementIn(this.host.ownerDocument), isKeyboardFocusEvent(event));
  }

  blur(): void {
    this.clearDescription();
    this.keyboard = undefined;
    this.paint();
  }

  syncSlot(slot: HTMLSlotElement): void {
    const label = slot.parentElement;
    if (!label?.hasAttribute('data-tooltip')) return;
    if (slot.assignedElements().length && collectComposedFocusTargets(slot).elements.length) label.removeAttribute('tabindex');
    else label.tabIndex = 0;
  }

  sync(root: ParentNode, initial: boolean): void {
    if (!this.hovered?.isConnected) this.hovered = undefined;
    if (!this.keyboard?.isConnected) this.keyboard = undefined;
    const focused = this.description;
    if (focused && composedContains(focused.anchor, focused.lease.target) && focused.anchor.isConnected) {
      focused.proxy.textContent = this.panel(focused.anchor)?.textContent ?? '';
    } else {
      this.clearDescription();
    }
    for (const slot of root.querySelectorAll<HTMLSlotElement>('[data-tooltip] slot')) this.syncSlot(slot);
    if (initial) {
      this.hovered = root.querySelector<HTMLElement>('.hint-anchor:hover') ?? undefined;
      const active = deepActiveElementIn(this.host.ownerDocument);
      const anchor = root.querySelector<HTMLElement>('.hint-anchor:focus-within');
      if (active && anchor) this.focus(anchor, active, active.matches(':focus-visible'));
    }
    this.paint();
  }

  disconnect(): void {
    this.hovered = undefined;
    this.keyboard = undefined;
    this.clearDescription();
    this.paint();
  }
}
