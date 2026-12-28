import { composedParentElement } from '../../../internal/active-element.js';
import { attributeOf, getRootNodeOf, isConnectedOf, matchesOf, querySelectorAllOf, shadowRootOf } from '../../../internal/safe-dom-read.js';
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';

// WAI-ARIA 1.2 aria-expanded roles, including inherited support. A semantic role alone does not
// make an image, heading or text field a disclosure control.
const EXPANDABLE_TRIGGER_ROLES = new Set([
  'application',
  'button',
  'checkbox',
  'combobox',
  'gridcell',
  'link',
  'listbox',
  'menuitem',
  'row',
  'rowheader',
  'tab',
  'treeitem',
  'columnheader',
  'menuitemcheckbox',
  'menuitemradio',
  'switch',
]);

export function supportsTriggerExpansion(element: HTMLElement): boolean {
  const role = attributeOf(element, 'role')?.trim().split(/\s+/)[0];
  if (role) return EXPANDABLE_TRIGGER_ROLES.has(role);
  if (matchesOf(element, 'button, a[href], select, summary')) return true;
  return (
    element.localName === 'input' &&
    ['button', 'submit', 'reset', 'image', 'checkbox'].includes((element as HTMLInputElement).type)
  );
}

const POPOVER_TRIGGER_ATTRIBUTES = ['role', 'tabindex', 'disabled', 'href', 'type'];

const TOOLTIP_TRIGGER_ATTRIBUTES = [
  'aria-disabled',
  'aria-expanded',
  'aria-hidden',
  'class',
  'disabled',
  'hidden',
  'href',
  'inert',
  'name',
  'role',
  'slot',
  'style',
  'tabindex',
  'type',
];

/**
 * Shared trigger MutationObserver + custom-element upgrade observer used by both `<lr-popover>`
 * and `<lr-tooltip>` to keep accessible trigger ARIA ownership synchronized across composed trees.
 */
export class OverlayTriggerObserver {
  private observer?: MutationObserver;
  private upgrades?: CustomElementUpgradeObserver;
  private cachedTrigger?: HTMLElement;
  private cachedAccessibleTrigger: HTMLElement | null = null;
  private cacheValid = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly mode: 'popover' | 'tooltip',
    private readonly onChange: () => void,
  ) {}

  /** Resolves the accessible trigger control, caching the lookup while observation is active and
   *  invalidating immediately on any trigger swap, DOM mutation, or custom-element upgrade. */
  resolveCached(
    trigger: HTMLElement | undefined,
    resolver: (element: HTMLElement) => HTMLElement,
  ): HTMLElement | null {
    if (!trigger) {
      this.invalidateCache();
      return null;
    }
    if (
      this.cacheValid &&
      this.cachedTrigger === trigger &&
      this.cachedAccessibleTrigger !== null &&
      isConnectedOf(this.cachedAccessibleTrigger)
    ) {
      return this.cachedAccessibleTrigger;
    }
    const resolved = resolver(trigger);
    this.cachedTrigger = trigger;
    this.cachedAccessibleTrigger = resolved;
    this.cacheValid = this.observer !== undefined;
    return resolved;
  }

  invalidateCache(): void {
    this.cacheValid = false;
    this.cachedTrigger = undefined;
    this.cachedAccessibleTrigger = null;
  }

  observe(trigger: HTMLElement | null, control: HTMLElement | null): void {
    this.observer?.disconnect();
    this.cacheValid = false;
    if (!trigger || !this.host.isConnected) {
      this.upgrades?.disconnect();
      return;
    }
    this.upgrades ??= new CustomElementUpgradeObserver(() => {
      this.invalidateCache();
      if (this.host.isConnected) this.onChange();
    });
    this.upgrades.observeElement(trigger);
    for (const pending of querySelectorAllOf(trigger, ':not(:defined)')) this.upgrades.observeElement(pending);
    const Observer = this.host.ownerDocument.defaultView?.MutationObserver;
    if (!Observer) return;
    this.observer ??= new Observer(() => {
      this.invalidateCache();
      if (this.host.isConnected) this.onChange();
    });
    const options: MutationObserverInit = {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: this.mode === 'popover' ? POPOVER_TRIGGER_ATTRIBUTES : TOOLTIP_TRIGGER_ATTRIBUTES,
    };
    if (this.mode === 'popover') {
      const roots = new Set<Node>([trigger]);
      const triggerRoot = shadowRootOf(trigger);
      if (triggerRoot) roots.add(triggerRoot);
      let current: Node | null = control;
      while (current && current !== trigger) {
        const root: Node = getRootNodeOf(current);
        if (root.nodeType !== 11 || !('host' in root)) break;
        roots.add(root);
        current = (root as ShadowRoot).host;
      }
      for (const root of roots) this.observer.observe(root, options);
    } else {
      this.observer.observe(trigger, options);
      for (let node: Element | null = control; node; node = composedParentElement(node)) {
        const shadow = shadowRootOf(node);
        if (shadow) this.observer.observe(shadow, options);
        if (node === trigger) break;
      }
    }
    if (this.cachedTrigger === trigger) this.cacheValid = true;
  }

  disconnectUpgrades(): void {
    this.invalidateCache();
    this.upgrades?.disconnect();
  }

  release(): void {
    this.invalidateCache();
    this.observer?.disconnect();
    this.observer = undefined;
    this.upgrades?.disconnect();
    this.upgrades = undefined;
  }
}
