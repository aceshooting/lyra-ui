import { expect, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { activateNonmodalOverlay } from './nonmodal-overlay-manager.js';
import { deepActiveElementIn as deepActiveElement } from './active-element.js';
import {
  activateOverlayStack,
  observeOverlayStack,
  type OverlayStackHandle,
} from './overlay-stack.js';

function createPanelHost(doc: Document = document) {
  const host = doc.createElement('section');
  const panel = doc.createElement('div');
  panel.tabIndex = -1;
  const first = doc.createElement('button');
  first.textContent = 'First';
  const last = doc.createElement('button');
  last.textContent = 'Last';
  panel.append(first, last);
  host.append(panel);
  doc.body.append(host);
  return { host, panel, first, last };
}

class DeferredAutofocusControl extends HTMLElement {
  reads = 0;
  private resolveUpdate?: () => void;
  private ready: Promise<void>;

  constructor() {
    super();
    this.ready = new Promise<void>((resolve) => {
      this.resolveUpdate = resolve;
    });
  }

  get updateComplete(): Promise<void> {
    this.reads += 1;
    return this.ready;
  }

  finishRender(): HTMLButtonElement {
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    const button = this.ownerDocument.createElement('button');
    button.setAttribute('autofocus', '');
    button.textContent = 'Ready';
    root.append(button);
    this.resolveUpdate?.();
    return button;
  }
}
if (!customElements.get('stack-deferred-autofocus')) {
  customElements.define('stack-deferred-autofocus', DeferredAutofocusControl);
}

class NeverReadyFallbackControl extends HTMLElement {
  reads = 0;
  readonly never = new Promise<void>(() => undefined);

  get updateComplete(): Promise<void> {
    this.reads += 1;
    return this.never;
  }
}
if (!customElements.get('stack-never-ready-fallback')) {
  customElements.define('stack-never-ready-fallback', NeverReadyFallbackControl);
}

class SlotForwarder extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).append(document.createElement('slot'));
  }
}
if (!customElements.get('stack-slot-forwarder')) {
  customElements.define('stack-slot-forwarder', SlotForwarder);
}

describe('overlay-stack modified keyboard navigation', () => {
  it('ignores Ctrl+Tab, Alt+Tab and Meta+Tab while preserving Shift+Tab and Shift+Escape', () => {
    const { host, panel, first, last } = createPanelHost();
    let escapes = 0;
    const handle = activateOverlayStack({
      host,
      panel: () => panel,
      modal: true,
      trapFocus: true,
      onEscape: () => { escapes += 1; },
    });
    try {
      last.focus();
      for (const modifier of ['ctrlKey', 'altKey', 'metaKey'] as const) {
        const event = new KeyboardEvent('keydown', {
          key: 'Tab',
          [modifier]: true,
          bubbles: true,
          cancelable: true,
        });
        document.dispatchEvent(event);
        expect(event.defaultPrevented, `${modifier}+Tab must not be prevented`).to.equal(false);
        expect(deepActiveElement(document) === last, `${modifier}+Tab must not move focus`).to.equal(true);
      }

      // Shift+Tab still wraps backward from first to last.
      first.focus();
      const shiftTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(shiftTab);
      expect(shiftTab.defaultPrevented).to.equal(true);
      expect(deepActiveElement(document) === last).to.equal(true);

      // Shift+Escape still dismisses, while Ctrl+Escape is ignored.
      const ctrlEscape = new KeyboardEvent('keydown', {
        key: 'Escape',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(ctrlEscape);
      expect(ctrlEscape.defaultPrevented).to.equal(false);
      expect(escapes).to.equal(0);

      const shiftEscape = new KeyboardEvent('keydown', {
        key: 'Escape',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(shiftEscape);
      expect(shiftEscape.defaultPrevented).to.equal(true);
      expect(escapes).to.equal(1);
    } finally {
      handle.deactivate({ restoreFocus: false });
      host.remove();
    }
  });

  it('lets a nonmodal popup pass Tab to the trap that contains the focus', async () => {
    const modal = createPanelHost();
    const popup = createPanelHost();
    let tabs = 0;
    const modalHandle = activateOverlayStack({
      host: modal.host,
      panel: () => modal.panel,
      modal: true,
      trapFocus: true,
      onEscape: () => undefined,
    });
    let popupHandle: OverlayStackHandle | undefined;
    try {
      await focusByKeyboard(modal.last, modal.panel);
      popupHandle = activateNonmodalOverlay({
        host: popup.host,
        panel: () => popup.panel,
        onEscape: () => undefined,
        onTab: () => { tabs += 1; },
      });
      await sendKeys({ press: 'Tab' });
      expect(tabs).to.equal(1);
      expect(deepActiveElement(document) === modal.first).to.equal(true);
      await sendKeys({ press: 'Shift+Tab' });
      expect(tabs).to.equal(2);
      expect(deepActiveElement(document) === modal.last).to.equal(true);
    } finally {
      popupHandle?.deactivate({ restoreFocus: false });
      modalHandle.deactivate({ restoreFocus: false });
      popup.host.remove();
      modal.host.remove();
    }
  });

  it('ignores modified Tab on non-trapping overlays without calling onTab or wrapping an underlying trap', () => {
    const modal = createPanelHost();
    const popup = createPanelHost();
    let tabs = 0;
    const modalHandle = activateOverlayStack({
      host: modal.host,
      panel: () => modal.panel,
      modal: true,
      trapFocus: true,
      onEscape: () => undefined,
    });
    const popupHandle = activateOverlayStack({
      host: popup.host,
      panel: () => popup.panel,
      modal: false,
      trapFocus: false,
      onEscape: () => undefined,
      onTab: () => { tabs += 1; },
    });
    try {
      modal.last.focus();
      for (const modifier of ['ctrlKey', 'altKey', 'metaKey'] as const) {
        const event = new KeyboardEvent('keydown', {
          key: 'Tab',
          [modifier]: true,
          bubbles: true,
          cancelable: true,
        });
        document.dispatchEvent(event);
        expect(event.defaultPrevented, `${modifier}+Tab must not wrap underlying trap`).to.equal(false);
        expect(tabs, `${modifier}+Tab must not call onTab`).to.equal(0);
        expect(deepActiveElement(document) === modal.last).to.equal(true);
      }

      const shiftTab = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.dispatchEvent(shiftTab);
      expect(tabs).to.equal(1);
    } finally {
      popupHandle.deactivate({ restoreFocus: false });
      modalHandle.deactivate({ restoreFocus: false });
      popup.host.remove();
      modal.host.remove();
    }
  });
});

describe('overlay-stack composed custom element scanning', () => {
  it('skips slot fallback nodes when the slot has assigned elements and traverses fallbacks when empty', async () => {
    const host = document.createElement('section');
    const panel = document.createElement('div');
    panel.tabIndex = -1;
    const slot = document.createElement('slot');
    const neverReady = document.createElement('stack-never-ready-fallback') as NeverReadyFallbackControl;
    slot.append(neverReady);
    panel.append(slot);
    host.attachShadow({ mode: 'open' }).append(panel);

    const slotted = document.createElement('stack-deferred-autofocus') as DeferredAutofocusControl;
    host.append(slotted);
    document.body.append(host);

    const handle = activateOverlayStack({
      host,
      panel: () => panel,
      modal: true,
      trapFocus: true,
      onEscape: () => undefined,
    });
    try {
      handle.focusInitial();
      const target = slotted.finishRender();
      await waitUntil(() => deepActiveElement(document) === target, 'slotted control takes autofocus without hanging on slot fallback');
      expect(neverReady.reads, 'assigned slot must not traverse fallback children').to.equal(0);
    } finally {
      handle.deactivate({ restoreFocus: false });
      host.remove();
    }

    // Empty slot: fallback control IS traversed and awaited.
    const emptyHost = document.createElement('section');
    const emptyPanel = document.createElement('div');
    emptyPanel.tabIndex = -1;
    const emptySlot = document.createElement('slot');
    const fallbackControl = document.createElement('stack-deferred-autofocus') as DeferredAutofocusControl;
    emptySlot.append(fallbackControl);
    emptyPanel.append(emptySlot);
    emptyHost.attachShadow({ mode: 'open' }).append(emptyPanel);
    document.body.append(emptyHost);

    const emptyHandle = activateOverlayStack({
      host: emptyHost,
      panel: () => emptyPanel,
      modal: true,
      trapFocus: true,
      onEscape: () => undefined,
    });
    try {
      emptyHandle.focusInitial();
      const fallbackTarget = fallbackControl.finishRender();
      await waitUntil(() => deepActiveElement(document) === fallbackTarget, 'fallback control in empty slot takes autofocus');
      expect(fallbackControl.reads).to.equal(1);
    } finally {
      emptyHandle.deactivate({ restoreFocus: false });
      emptyHost.remove();
    }
  });

  it('deduplicates elements across nested forwarding slots without exhausting the scan budget', async () => {
    const host = document.createElement('section');
    const panel = document.createElement('div');
    panel.tabIndex = -1;

    // Placed first in panel.children so it is popped last from the LIFO pending stack.
    const siblingTarget = document.createElement('stack-deferred-autofocus') as DeferredAutofocusControl;

    // 12 nested forwarding shadow hosts would expand to 2^12 = 4096 visits without deduplication,
    // exhausting the 2000-node scan budget before reaching siblingTarget.
    const outerForwarder = document.createElement('stack-slot-forwarder');
    let cursor: HTMLElement = outerForwarder;
    for (let depth = 0; depth < 12; depth += 1) {
      const next = document.createElement('stack-slot-forwarder');
      cursor.append(next);
      cursor = next;
    }
    const innerControl = document.createElement('stack-deferred-autofocus') as DeferredAutofocusControl;
    cursor.append(innerControl);

    panel.append(siblingTarget, outerForwarder);
    host.append(panel);
    document.body.append(host);

    const handle = activateOverlayStack({
      host,
      panel: () => panel,
      modal: true,
      trapFocus: true,
      onEscape: () => undefined,
    });
    try {
      handle.focusInitial();
      expect(innerControl.reads, 'each custom element is scanned at most once').to.equal(1);
      expect(siblingTarget.reads, 'scan budget survives nested slots and reaches earlier siblings').to.equal(1);
      innerControl.finishRender();
      const target = siblingTarget.finishRender();
      await waitUntil(() => deepActiveElement(document) === target, 'earlier sibling receives autofocus');
    } finally {
      handle.deactivate({ restoreFocus: false });
      host.remove();
    }
  });
});

describe('overlay-stack reentrant unregister and suspend', () => {
  it('preserves the live stack-index lease when onUnregistered re-registers the entry in another document', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    await waitUntil(() => frame.contentDocument?.readyState === 'complete');
    const frameDoc = frame.contentDocument!;

    const { host, panel } = createPanelHost(document);
    let handle!: OverlayStackHandle;
    let reentered = false;
    handle = activateOverlayStack({
      host,
      panel: () => panel,
      modal: false,
      trapFocus: false,
      onEscape: () => undefined,
      onUnregistered: () => {
        if (reentered) return undefined;
        reentered = true;
        frameDoc.body.append(host);
        handle.resume();
        return undefined;
      },
    });
    try {
      handle.suspend();
      expect(reentered).to.equal(true);
      expect(handle.isTopmost(), 'entry re-registered in the target document').to.equal(true);
      expect(
        host.style.getPropertyValue('--lr-overlay-stack-index'),
        're-registered live lease must not be stripped by outer unregisterEntry',
      ).to.equal('1000');
    } finally {
      handle.deactivate({ restoreFocus: false });
      host.remove();
      frame.remove();
    }
  });

  it('increments suspendGeneration before syncEntryRegistration so reentrant resume/focusInitial is not invalidated', async () => {
    const host = document.createElement('section');
    const panel = document.createElement('div');
    panel.tabIndex = -1;
    const control = document.createElement('stack-deferred-autofocus') as DeferredAutofocusControl;
    panel.append(control);
    host.append(panel);
    document.body.append(host);

    let handle!: OverlayStackHandle;
    let reentered = false;
    handle = activateOverlayStack({
      host,
      panel: () => panel,
      modal: true,
      trapFocus: true,
      onEscape: () => undefined,
      onUnregistered: () => {
        if (reentered) return undefined;
        reentered = true;
        handle.resume();
        handle.focusInitial();
        return undefined;
      },
    });
    try {
      handle.suspend();
      expect(reentered).to.equal(true);
      const target = control.finishRender();
      await waitUntil(
        () => deepActiveElement(document) === target,
        'reentrant focusInitial after resume keeps its generation and focuses the late target',
      );
    } finally {
      handle.deactivate({ restoreFocus: false });
      host.remove();
    }
  });

  it('preserves repaired focus on post-disconnect teardown while still restoring lost focus', async () => {
    const trigger = document.createElement('button');
    const repaired = document.createElement('button');
    document.body.append(trigger, repaired);

    const first = createPanelHost();
    let firstHandle: OverlayStackHandle | undefined;
    const second = createPanelHost();
    let secondHandle: OverlayStackHandle | undefined;
    try {
      trigger.focus();
      firstHandle = activateOverlayStack({
        host: first.host,
        panel: () => first.panel,
        modal: true,
        trapFocus: true,
        onEscape: () => undefined,
      });
      first.first.focus();
      first.host.remove();
      firstHandle.suspend();
      repaired.focus();
      await Promise.resolve();
      expect(firstHandle.isActive()).to.equal(false);
      expect(deepActiveElement(document) === repaired).to.equal(true);

      trigger.focus();
      secondHandle = activateOverlayStack({
        host: second.host,
        panel: () => second.panel,
        modal: true,
        trapFocus: true,
        onEscape: () => undefined,
      });
      second.first.focus();
      second.host.remove();
      secondHandle.suspend();
      await Promise.resolve();
      expect(secondHandle.isActive()).to.equal(false);
      expect(deepActiveElement(document) === trigger).to.equal(true);
    } finally {
      firstHandle?.deactivate({ restoreFocus: false });
      secondHandle?.deactivate({ restoreFocus: false });
      first.host.remove();
      second.host.remove();
      trigger.remove();
      repaired.remove();
    }
  });

  it('keeps focus inside a surviving trap and reclaims escaped focus on post-disconnect teardown', async () => {
    const outside = document.createElement('button');
    document.body.append(outside);
    const bottom = createPanelHost();
    const firstTop = createPanelHost();
    const secondTop = createPanelHost();
    const bottomHandle = activateOverlayStack({
      host: bottom.host,
      panel: () => bottom.panel,
      modal: false,
      trapFocus: true,
      onEscape: () => undefined,
    });
    let firstTopHandle: OverlayStackHandle | undefined;
    let secondTopHandle: OverlayStackHandle | undefined;
    try {
      bottom.first.focus();
      firstTopHandle = activateOverlayStack({
        host: firstTop.host,
        panel: () => firstTop.panel,
        modal: false,
        trapFocus: true,
        onEscape: () => undefined,
      });
      firstTop.first.focus();
      firstTop.host.remove();
      firstTopHandle.suspend();
      bottom.last.focus();
      await Promise.resolve();
      expect(firstTopHandle.isActive()).to.equal(false);
      expect(deepActiveElement(document) === bottom.last).to.equal(true);

      secondTopHandle = activateOverlayStack({
        host: secondTop.host,
        panel: () => secondTop.panel,
        modal: false,
        trapFocus: true,
        restoreFocusTo: bottom.last,
        onEscape: () => undefined,
      });
      secondTop.first.focus();
      secondTop.host.remove();
      secondTopHandle.suspend();
      outside.focus();
      await Promise.resolve();
      expect(secondTopHandle.isActive()).to.equal(false);
      expect(deepActiveElement(document) === bottom.first).to.equal(true);
    } finally {
      firstTopHandle?.deactivate({ restoreFocus: false });
      secondTopHandle?.deactivate({ restoreFocus: false });
      bottomHandle.deactivate({ restoreFocus: false });
      firstTop.host.remove();
      secondTop.host.remove();
      bottom.host.remove();
      outside.remove();
    }
  });

  it('handles bulk disconnect of 60 simultaneous active overlays without stack recursion or stale styles', async () => {
    const tagName = 'stack-bulk-disconnect-host';
    if (!customElements.get(tagName)) {
      class BulkDisconnectOverlayHost extends HTMLElement {
        handle?: OverlayStackHandle;
        panel!: HTMLDivElement;

        connectedCallback(): void {
          if (!this.panel) {
            this.panel = this.ownerDocument.createElement('div');
            this.panel.tabIndex = -1;
            this.append(this.panel);
          }
          this.handle = activateOverlayStack({
            host: this,
            panel: () => this.panel,
            modal: false,
            trapFocus: false,
            onEscape: () => undefined,
          });
        }

        disconnectedCallback(): void {
          this.handle?.suspend();
        }
      }
      customElements.define(tagName, BulkDisconnectOverlayHost);
    }

    const container = document.createElement('div');
    document.body.append(container);
    const hosts: Array<HTMLElement & { handle?: OverlayStackHandle }> = [];
    try {
      for (let index = 0; index < 60; index += 1) {
        const el = document.createElement(tagName) as HTMLElement & { handle?: OverlayStackHandle };
        hosts.push(el);
        container.append(el);
      }
      expect(hosts.every((el) => el.handle?.isActive() === true)).to.equal(true);
      expect(hosts[0]!.style.getPropertyValue('--lr-overlay-stack-index')).to.equal('1000');
      expect(hosts[59]!.style.getPropertyValue('--lr-overlay-stack-index')).to.equal('1118');

      expect(() => container.replaceChildren()).to.not.throw();
      expect(hosts.every((el) => el.style.getPropertyValue('--lr-overlay-stack-index') === '')).to.equal(true);
      await Promise.resolve();
      expect(hosts.every((el) => el.handle?.isActive() === false)).to.equal(true);

      // Partial bulk disconnect: remove the first 20 of 40 and verify the surviving 20 re-index cleanly.
      const firstBatch = document.createElement('div');
      const secondBatch = document.createElement('div');
      container.append(firstBatch, secondBatch);
      const removed: Array<HTMLElement & { handle?: OverlayStackHandle }> = [];
      const kept: Array<HTMLElement & { handle?: OverlayStackHandle }> = [];
      for (let index = 0; index < 20; index += 1) {
        const el = document.createElement(tagName) as HTMLElement & { handle?: OverlayStackHandle };
        removed.push(el);
        firstBatch.append(el);
      }
      for (let index = 0; index < 20; index += 1) {
        const el = document.createElement(tagName) as HTMLElement & { handle?: OverlayStackHandle };
        kept.push(el);
        secondBatch.append(el);
      }
      expect(() => firstBatch.replaceChildren()).to.not.throw();
      expect(removed.every((el) => el.style.getPropertyValue('--lr-overlay-stack-index') === '')).to.equal(true);
      expect(kept[0]!.style.getPropertyValue('--lr-overlay-stack-index')).to.equal('1000');
      expect(kept[19]!.style.getPropertyValue('--lr-overlay-stack-index')).to.equal('1038');
      expect(kept[19]!.handle?.isTopmost()).to.equal(true);

      secondBatch.replaceChildren();
      await Promise.resolve();
      expect(kept.every((el) => el.handle?.isActive() === false)).to.equal(true);
    } finally {
      for (const el of hosts) el.handle?.deactivate({ restoreFocus: false });
      container.remove();
    }
  });

  it('re-reconciles iteratively when style writes or stack observers mutate the stack mid-flush', () => {
    const first = createPanelHost();
    const second = createPanelHost();
    const third = createPanelHost();
    let firstHandle!: OverlayStackHandle;
    let secondHandle!: OverlayStackHandle;
    let thirdHandle!: OverlayStackHandle;
    let observerMutated = false;
    let styleWriteMutated = false;
    const stopObserving = observeOverlayStack(document, (snapshot) => {
      if (!observerMutated && snapshot.entries.length === 3) {
        observerMutated = true;
        // Suspending from inside a stack observer must re-enter flushStackState cleanly.
        firstHandle.suspend();
      }
    });
    const origSecondSet = second.host.style.setProperty.bind(second.host.style);
    try {
      firstHandle = activateOverlayStack({
        host: first.host,
        panel: () => first.panel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      secondHandle = activateOverlayStack({
        host: second.host,
        panel: () => second.panel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      // Intercept setProperty on second.host to simulate a [CEReactions] stack mutation mid-updateStackStyles.
      second.host.style.setProperty = ((...args: Parameters<CSSStyleDeclaration['setProperty']>) => {
        origSecondSet(...args);
        if (!styleWriteMutated && firstHandle.isActive()) {
          styleWriteMutated = true;
          firstHandle.resume();
        }
      }) as CSSStyleDeclaration['setProperty'];
      thirdHandle = activateOverlayStack({
        host: third.host,
        panel: () => third.panel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      expect(observerMutated).to.equal(true);
      expect(styleWriteMutated).to.equal(true);
      // Resuming `firstHandle` preserves its original stack order below `second` and `third`.
      expect(first.host.style.getPropertyValue('--lr-overlay-stack-index')).to.equal('1000');
      expect(second.host.style.getPropertyValue('--lr-overlay-stack-index')).to.equal('1002');
      expect(third.host.style.getPropertyValue('--lr-overlay-stack-index')).to.equal('1004');
    } finally {
      second.host.style.setProperty = origSecondSet;
      stopObserving();
      thirdHandle?.deactivate({ restoreFocus: false });
      secondHandle?.deactivate({ restoreFocus: false });
      firstHandle?.deactivate({ restoreFocus: false });
      first.host.remove();
      second.host.remove();
      third.host.remove();
    }
  });
});

describe('overlay-stack base readings', () => {
  it('reads each base once, before an entry acquires or releases its resources', () => {
    const log: string[] = [];
    const hosts = [createPanelHost(), createPanelHost()];
    const nativeComputed = window.getComputedStyle;
    window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
      const index = hosts.findIndex(({ host }) => host === element);
      if (index !== -1) log.push(`read ${index}`);
      return nativeComputed.call(window, element, pseudo);
    }) as typeof window.getComputedStyle;
    const handles: OverlayStackHandle[] = [];
    const activate = (index: number): void => {
      const { host, panel } = hosts[index]!;
      handles.push(activateOverlayStack({
        host,
        panel: () => panel,
        onEscape: () => undefined,
        modal: true,
        trapFocus: true,
        onRegistered: () => { log.push(`acquire ${index}`); },
        onUnregistered: () => { log.push(`release ${index}`); return undefined; },
      }));
    };
    const indexOf = (index: number): string => hosts[index]!.host.style.getPropertyValue('--lr-overlay-stack-index');
    const stackLog = (): string[] => log.splice(0);
    try {
      activate(0);
      expect(stackLog()).to.deep.equal(['read 0', 'acquire 0']);
      hosts[1]!.host.style.setProperty('--lr-overlay-stack-base', '3000');
      activate(1);
      // Existing entries reuse their cached stack base while their inline override is unchanged.
      expect(stackLog()).to.deep.equal(['read 1', 'acquire 1']);
      expect([indexOf(0), indexOf(1)]).to.deep.equal(['1000', '3002']);

      // A base changed in between is picked up by the next registration change.
      hosts[0]!.host.style.setProperty('--lr-overlay-stack-base', '2000');
      handles[1]!.deactivate({ restoreFocus: false });
      expect(stackLog().filter((entry) => entry !== 'read 1').slice(0, 2)).to.deep.equal(['read 0', 'release 1']);
      expect([indexOf(0), indexOf(1)]).to.deep.equal(['2000', '']);
    } finally {
      for (const handle of handles) handle.deactivate({ restoreFocus: false });
      window.getComputedStyle = nativeComputed;
      for (const { host } of hosts) host.remove();
    }
  });

  it('follows an inherited base that changes between two activations of one task', async () => {
    const theme = document.createElement('div');
    const [first, second] = [createPanelHost(), createPanelHost()] as const;
    document.body.append(theme);
    theme.append(first.host);
    const open = ({ host, panel }: typeof first): OverlayStackHandle =>
      activateOverlayStack({ host, panel: () => panel, onEscape: () => undefined, modal: false, trapFocus: false });
    theme.style.setProperty('--lr-overlay-stack-base', '1000');
    const handles = [open(first)];
    try {
      theme.style.setProperty('--lr-overlay-stack-base', '5000');
      handles.push(open(second));
      await Promise.resolve();
      expect([first, second].map(({ host }) => host.style.getPropertyValue('--lr-overlay-stack-index'))).to.deep.equal(['5000', '5002']);
    } finally {
      for (const handle of handles) handle.deactivate({ restoreFocus: false });
      theme.remove();
      second.host.remove();
    }
  });

  it('keeps the index inherited from an enclosing host while open, and follows a changed explicit base', async () => {
    const [outer, inner, other] = [createPanelHost(), createPanelHost(), createPanelHost()] as const;
    outer.host.append(inner.host);
    const nextTask = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
    const open = async ({ host, panel }: typeof outer): Promise<OverlayStackHandle> => {
      const handle = activateOverlayStack({ host, panel: () => panel, onEscape: () => undefined, modal: false, trapFocus: false });
      await nextTask();
      return handle;
    };
    const indicesAfterChange = async (): Promise<string[]> => {
      (await open(other)).deactivate({ restoreFocus: false });
      await nextTask();
      return [inner, outer].map(({ host }) => host.style.getPropertyValue('--lr-overlay-stack-index'));
    };
    const handles = [await open(inner), await open(outer)];
    try {
      for (let round = 0; round < 3; round += 1) expect(await indicesAfterChange()).to.deep.equal(['1000', '1002']);
      outer.host.style.setProperty('--lr-overlay-stack-base', '3000');
      expect(await indicesAfterChange()).to.deep.equal(['3000', '3002']);
      outer.host.style.removeProperty('--lr-overlay-stack-base');
      expect(await indicesAfterChange()).to.deep.equal(['1000', '1002']);
    } finally {
      for (const handle of handles) handle.deactivate({ restoreFocus: false });
      for (const { host } of [inner, outer, other]) host.remove();
    }
  });
});

describe('overlay-stack focus preservation and nested modal recovery', () => {
  it('preserves focus already moved outside a closing non-modal overlay', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Opener';
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    document.body.append(opener, outside);
    const nonmodal = createPanelHost();
    let handle: OverlayStackHandle | undefined;
    try {
      opener.focus();
      handle = activateOverlayStack({
        host: nonmodal.host,
        panel: () => nonmodal.panel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      outside.focus();
      handle.deactivate();
      expect(deepActiveElement(document) === outside).to.equal(true);
    } finally {
      handle?.deactivate({ restoreFocus: false });
      nonmodal.host.remove();
      opener.remove();
      outside.remove();
    }
  });

  it('scopes removed-opener recovery inside a parent modal and records opener owners on updateRestoreFocusTo', () => {
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    const parentTrigger = document.createElement('button');
    parentTrigger.textContent = 'Parent trigger';
    document.body.append(outside, parentTrigger);

    const parent = createPanelHost();
    const child = createPanelHost();
    const menuOverlay = createPanelHost();
    let parentHandle: OverlayStackHandle | undefined;
    let childHandle: OverlayStackHandle | undefined;
    let menuHandle: OverlayStackHandle | undefined;
    try {
      // 1. Removed opener inside a nested modal lands on a sibling inside the parent modal.
      parentTrigger.focus();
      parentHandle = activateOverlayStack({
        host: parent.host,
        panel: () => parent.panel,
        modal: true,
        trapFocus: true,
        onEscape: () => undefined,
      });
      parent.first.focus();
      childHandle = activateOverlayStack({
        host: child.host,
        panel: () => child.panel,
        modal: true,
        trapFocus: true,
        onEscape: () => undefined,
      });
      child.first.focus();
      parent.first.remove();
      childHandle.deactivate();
      expect(deepActiveElement(document) === parent.last).to.equal(true);
      parentHandle.deactivate({ restoreFocus: false });

      // 2. updateRestoreFocusTo records the owning overlay so closing it falls back to its opener.
      parentTrigger.focus();
      menuHandle = activateOverlayStack({
        host: menuOverlay.host,
        panel: () => menuOverlay.panel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      menuOverlay.first.focus();
      childHandle = activateOverlayStack({
        host: child.host,
        panel: () => child.panel,
        modal: true,
        trapFocus: true,
        restoreFocusTo: outside,
        onEscape: () => undefined,
      });
      childHandle.updateRestoreFocusTo(menuOverlay.first);
      child.first.focus();
      menuHandle.deactivate({ restoreFocus: false });
      menuOverlay.host.hidden = true;
      childHandle.deactivate();
      expect(deepActiveElement(document) === parentTrigger).to.equal(true);
    } finally {
      childHandle?.deactivate({ restoreFocus: false });
      menuHandle?.deactivate({ restoreFocus: false });
      parentHandle?.deactivate({ restoreFocus: false });
      parent.host.remove();
      child.host.remove();
      menuOverlay.host.remove();
      outside.remove();
      parentTrigger.remove();
    }
  });

  it('restores focus to the recorded target when the active element outside a closing modal was inert before cleanup', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Opener';
    const inertedOutside = document.createElement('button');
    inertedOutside.textContent = 'Inerted outside';
    document.body.append(opener, inertedOutside);
    const modal = createPanelHost();
    let handle: OverlayStackHandle | undefined;
    try {
      opener.focus();
      handle = activateOverlayStack({
        host: modal.host,
        panel: () => modal.panel,
        modal: true,
        trapFocus: true,
        restoreFocusTo: opener,
        onEscape: () => undefined,
        onRegistered: () => {
          inertedOutside.focus();
          inertedOutside.inert = true;
        },
        onUnregistered: () => {
          inertedOutside.inert = false;
          return undefined;
        },
      });
      handle.deactivate();
      expect(deepActiveElement(document) === opener).to.equal(true);
    } finally {
      handle?.deactivate({ restoreFocus: false });
      inertedOutside.inert = false;
      modal.host.remove();
      opener.remove();
      inertedOutside.remove();
    }
  });

  it('hands focus to a surviving non-modal overlay when the closing upper overlay loses its outside opener', () => {
    const wrapper = document.createElement('div');
    const sibling = document.createElement('button');
    sibling.textContent = 'Sibling';
    const opener = document.createElement('button');
    opener.textContent = 'Opener';
    wrapper.append(sibling, opener);
    document.body.append(wrapper);
    const lower = createPanelHost();
    const upper = createPanelHost();
    let lowerHandle: OverlayStackHandle | undefined;
    let upperHandle: OverlayStackHandle | undefined;
    try {
      opener.focus();
      lowerHandle = activateOverlayStack({
        host: lower.host,
        panel: () => lower.panel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      upperHandle = activateOverlayStack({
        host: upper.host,
        panel: () => upper.panel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      upper.first.focus();
      opener.remove();
      upperHandle.deactivate();
      expect(deepActiveElement(document) === lower.first).to.equal(true);
    } finally {
      upperHandle?.deactivate({ restoreFocus: false });
      lowerHandle?.deactivate({ restoreFocus: false });
      upper.host.remove();
      lower.host.remove();
      wrapper.remove();
    }
  });

  it('scales stack-base style reads linearly across K stacked overlays and skips pending-autofocus scans when a control takes focus', () => {
    const count = 16;
    const hosts = Array.from({ length: count }, () => createPanelHost());
    const handles: OverlayStackHandle[] = [];
    const hostSet = new Set<Element>(hosts.map(({ host }) => host));
    let styleReads = 0;
    const nativeComputed = window.getComputedStyle;
    window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
      if (hostSet.has(element)) styleReads += 1;
      return nativeComputed.call(window, element, pseudo);
    }) as typeof window.getComputedStyle;
    const neverReady = document.createElement('stack-never-ready-fallback') as NeverReadyFallbackControl;
    hosts[count - 1]!.panel.append(neverReady);
    try {
      for (let index = 0; index < count; index += 1) {
        const entry = hosts[index]!;
        handles.push(activateOverlayStack({
          host: entry.host,
          panel: () => entry.panel,
          modal: true,
          trapFocus: true,
          onEscape: () => undefined,
        }));
      }
      expect(styleReads, 'stack base reads are O(K), not O(K^2)').to.be.at.most(count * 2);
      for (let index = 1; index < count; index += 1) {
        const prev = Number(hosts[index - 1]!.host.style.getPropertyValue('--lr-overlay-stack-index'));
        const curr = Number(hosts[index]!.host.style.getPropertyValue('--lr-overlay-stack-index'));
        expect(curr).to.be.greaterThan(prev);
      }

      // When synchronous focus lands on an interactive descendant with no [autofocus] candidates,
      // focusInitial skips scanning custom elements for pending autofocus.
      handles[count - 1]!.focusInitial();
      expect(deepActiveElement(document) === hosts[count - 1]!.first).to.equal(true);
      expect(neverReady.reads).to.equal(0);

      for (let index = count - 1; index >= 0; index -= 1) {
        handles[index]!.deactivate({ restoreFocus: false });
      }
      expect(styleReads, 'teardown performs zero extra base reads for unchanged overlays').to.be.at.most(count * 2);
    } finally {
      for (const handle of handles) handle.deactivate({ restoreFocus: false });
      window.getComputedStyle = nativeComputed;
      for (const { host } of hosts) host.remove();
    }
  });

  it('covers synchronous and shadow-panel autofocus, rejecting updateComplete, and inactive guard paths', async () => {
    class RejectingUpdateControl extends HTMLElement {
      get updateComplete(): Promise<void> {
        return Promise.reject(new Error('update failed'));
      }
    }
    if (!customElements.get('stack-rejecting-update-control')) {
      customElements.define('stack-rejecting-update-control', RejectingUpdateControl);
    }

    // Synchronous [autofocus] target inside panel wins in focusInitial, and focusAutofocus returns
    // false once focus already sits inside the panel.
    const syncOverlay = createPanelHost();
    syncOverlay.last.setAttribute('autofocus', '');
    const syncHandle = activateOverlayStack({
      host: syncOverlay.host,
      panel: () => syncOverlay.panel,
      modal: true,
      trapFocus: true,
      onEscape: () => undefined,
    });
    try {
      syncHandle.focusInitial();
      expect(deepActiveElement(document) === syncOverlay.last).to.equal(true);
      expect(syncHandle.focusAutofocus()).to.equal(false);
    } finally {
      syncHandle.deactivate({ restoreFocus: false });
      syncOverlay.host.remove();
    }
    // updateRestoreFocusTo after deactivation is a safe no-op.
    syncHandle.updateRestoreFocusTo(document.body);

    // Native disabled [autofocus] candidate with no custom element skips pending retry cleanly.
    const disabledHost = document.body.appendChild(document.createElement('section'));
    const disabledPanel = disabledHost.appendChild(document.createElement('div'));
    disabledPanel.tabIndex = -1;
    const disabledAuto = disabledPanel.appendChild(document.createElement('button'));
    disabledAuto.setAttribute('autofocus', '');
    disabledAuto.disabled = true;
    const disabledHandle = activateOverlayStack({
      host: disabledHost,
      panel: () => disabledPanel,
      modal: true,
      trapFocus: true,
      onEscape: () => undefined,
    });
    try {
      disabledHandle.focusInitial();
      expect(deepActiveElement(document) === disabledPanel).to.equal(true);
    } finally {
      disabledHandle.deactivate({ restoreFocus: false });
      disabledHost.remove();
    }

    // Panel with its own shadow root containing a deferred autofocus control plus a rejecting control.
    const shadowHost = document.body.appendChild(document.createElement('section'));
    const shadowPanel = shadowHost.appendChild(document.createElement('div'));
    shadowPanel.tabIndex = -1;
    const shadowRoot = shadowPanel.attachShadow({ mode: 'open' });
    const rejecting = document.createElement('stack-rejecting-update-control');
    const deferred = document.createElement('stack-deferred-autofocus') as DeferredAutofocusControl;
    shadowRoot.append(rejecting, deferred);
    const shadowHandle = activateOverlayStack({
      host: shadowHost,
      panel: () => shadowPanel,
      modal: true,
      trapFocus: true,
      onEscape: () => undefined,
    });
    try {
      shadowHandle.focusInitial();
      const readyBtn = deferred.finishRender();
      await waitUntil(() => deepActiveElement(document) === readyBtn);
    } finally {
      shadowHandle.deactivate({ restoreFocus: false });
      shadowHost.remove();
    }
  });

  it('traps Tab on empty panels and auxiliary roots, respects native modal dialog boundaries, and handles missing documentElement', () => {
    // Empty trapping panel keeps focus on the panel when Tab is pressed.
    const emptyHost = document.body.appendChild(document.createElement('section'));
    const emptyPanel = emptyHost.appendChild(document.createElement('div'));
    emptyPanel.tabIndex = -1;
    const emptyHandle = activateOverlayStack({
      host: emptyHost,
      panel: () => emptyPanel,
      modal: true,
      trapFocus: true,
      onEscape: () => undefined,
    });
    try {
      emptyPanel.focus();
      const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      document.dispatchEvent(tabEvent);
      expect(tabEvent.defaultPrevented).to.equal(true);
      expect(deepActiveElement(document) === emptyPanel).to.equal(true);
    } finally {
      emptyHandle.deactivate({ restoreFocus: false });
      emptyHost.remove();
    }

    // Focus on a non-stop heading inside a panel with auxiliaryRoots advances to the next stop.
    const auxHost = document.body.appendChild(document.createElement('section'));
    const auxPanel = auxHost.appendChild(document.createElement('div'));
    auxPanel.tabIndex = -1;
    const heading = auxPanel.appendChild(document.createElement('h2'));
    heading.tabIndex = -1;
    const panelBtn = auxPanel.appendChild(document.createElement('button'));
    const auxRoot = document.body.appendChild(document.createElement('div'));
    const auxBtn = auxRoot.appendChild(document.createElement('button'));
    const auxHandle = activateOverlayStack({
      host: auxHost,
      panel: () => auxPanel,
      auxiliaryRoots: () => [auxRoot],
      modal: true,
      trapFocus: true,
      onEscape: () => undefined,
    });
    try {
      heading.focus();
      const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      document.dispatchEvent(tabEvent);
      expect(tabEvent.defaultPrevented).to.equal(true);
      expect(deepActiveElement(document) === panelBtn || deepActiveElement(document) === auxBtn).to.equal(true);
    } finally {
      auxHandle.deactivate({ restoreFocus: false });
      auxHost.remove();
      auxRoot.remove();
    }

    // Native <dialog> modal blocks Escape on an outside overlay and blocks Tab wrap into an outside trap.
    const outsideTrap = createPanelHost();
    const nativeDialog = document.body.appendChild(document.createElement('dialog'));
    const insideHost = nativeDialog.appendChild(document.createElement('section'));
    const insidePanel = insideHost.appendChild(document.createElement('div'));
    insidePanel.tabIndex = -1;
    const insideBtn = insidePanel.appendChild(document.createElement('button'));
    let outsideEscapes = 0;
    const outsideHandle = activateOverlayStack({
      host: outsideTrap.host,
      panel: () => outsideTrap.panel,
      modal: true,
      trapFocus: true,
      onEscape: () => { outsideEscapes += 1; },
    });
    let insideHandle: OverlayStackHandle | undefined;
    try {
      nativeDialog.showModal();
      const escEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      document.dispatchEvent(escEvent);
      expect(outsideEscapes, 'outside overlay does not claim Escape while native modal is active').to.equal(0);

      insideHandle = activateOverlayStack({
        host: insideHost,
        panel: () => insidePanel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      insideBtn.focus();
      const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      document.dispatchEvent(tabEvent);
      expect(tabEvent.defaultPrevented, 'popup inside native dialog does not wrap into outside trap').to.equal(false);
    } finally {
      insideHandle?.deactivate({ restoreFocus: false });
      outsideHandle.deactivate({ restoreFocus: false });
      if (nativeDialog.open) nativeDialog.close();
      nativeDialog.remove();
      outsideTrap.host.remove();
    }

    // Disconnected host in a frame whose documentElement is temporarily absent resolves STACK_BASE.
    const frame = document.body.appendChild(document.createElement('iframe'));
    const frameDoc = frame.contentDocument!;
    const root = frameDoc.documentElement;
    const detachedHost = frameDoc.createElement('section');
    const detachedPanel = frameDoc.createElement('div');
    detachedHost.append(detachedPanel);
    let detachedHandle: OverlayStackHandle | undefined;
    try {
      root.remove();
      detachedHandle = activateOverlayStack({
        host: detachedHost,
        panel: () => detachedPanel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      expect(detachedHost.style.getPropertyValue('--lr-overlay-stack-index')).to.equal('1000');
    } finally {
      detachedHandle?.deactivate({ restoreFocus: false });
      if (!root.isConnected) frameDoc.append(root);
      frame.remove();
    }
  });

  it('preserves focus moved by resolvers, excludes a closed owner host during ancestor lookup, reclaims traps, and handles delayed reclaim', async () => {
    const outsideBtn = document.body.appendChild(document.createElement('button'));
    const moverBtn = document.body.appendChild(document.createElement('button'));
    const lower = createPanelHost();
    const upper = createPanelHost();
    let lowerHandle: OverlayStackHandle | undefined;
    let upperHandle: OverlayStackHandle | undefined;
    try {
      // 1. Live function resolver on upper is untouched by rebaseReturnTargets when lower closes;
      //    and a closed owner's resolver that moves focus is respected as 'preserved'.
      lowerHandle = activateOverlayStack({
        host: lower.host,
        panel: () => lower.panel,
        modal: false,
        trapFocus: false,
        restoreFocusTo: () => {
          moverBtn.focus();
          return null;
        },
        onEscape: () => undefined,
      });
      lower.first.focus();
      upperHandle = activateOverlayStack({
        host: upper.host,
        panel: () => upper.panel,
        modal: false,
        trapFocus: false,
        restoreFocusTo: () => lower.first,
        onEscape: () => undefined,
      });
      upper.first.focus();
      lowerHandle.deactivate({ restoreFocus: false });
      lower.first.disabled = true;
      upperHandle.deactivate({ restoreFocus: true });
      expect(deepActiveElement(document) === moverBtn, 'focus moved by closed owner resolver is preserved').to.equal(true);
      lower.first.disabled = false;

      // 2. Direct restoreFocusTo resolver moving focus itself returns 'preserved' immediately.
      const direct = createPanelHost();
      const directHandle = activateOverlayStack({
        host: direct.host,
        panel: () => direct.panel,
        modal: false,
        trapFocus: false,
        restoreFocusTo: () => {
          outsideBtn.focus();
          return null;
        },
        onEscape: () => undefined,
      });
      direct.first.focus();
      directHandle.deactivate({ restoreFocus: true });
      expect(deepActiveElement(document) === outsideBtn).to.equal(true);
      direct.host.remove();

      // 3. Closed owner whose own return target lives inside its own host exercises excludeHost.
      const selfHost = document.body.appendChild(document.createElement('section'));
      const selfTrigger = selfHost.appendChild(document.createElement('button'));
      selfTrigger.disabled = true;
      const selfPanel = selfHost.appendChild(document.createElement('div'));
      const selfOpener = selfPanel.appendChild(document.createElement('button'));
      const ownerHandle = activateOverlayStack({
        host: selfHost,
        panel: () => selfPanel,
        modal: false,
        trapFocus: false,
        restoreFocusTo: selfTrigger,
        onEscape: () => undefined,
      });
      const childOverlay = createPanelHost();
      const childHandle = activateOverlayStack({
        host: childOverlay.host,
        panel: () => childOverlay.panel,
        modal: false,
        trapFocus: false,
        restoreFocusTo: () => selfOpener,
        onEscape: () => undefined,
      });
      selfOpener.disabled = true;
      ownerHandle.deactivate({ restoreFocus: false });
      childOverlay.first.focus();
      childHandle.deactivate({ restoreFocus: true });
      childOverlay.host.remove();
      selfHost.remove();

      // 4. Closing a nonmodal overlay while focus sits on an outside control lets an underlying trap reclaim it.
      lowerHandle = activateOverlayStack({
        host: lower.host,
        panel: () => lower.panel,
        modal: false,
        trapFocus: true,
        onEscape: () => undefined,
      });
      upperHandle = activateOverlayStack({
        host: upper.host,
        panel: () => upper.panel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      outsideBtn.focus();
      upperHandle.deactivate({ restoreFocus: true });
      expect(deepActiveElement(document) === lower.first, 'underlying trap reclaims outside focus').to.equal(true);

      // 5. Closing a nonmodal overlay with restoreFocus: false while focus is momentarily on body
      //    reclaims focus into the underlying trap on the next macrotask, and skips if trap closed.
      upperHandle = activateOverlayStack({
        host: upper.host,
        panel: () => upper.panel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      (document.activeElement as HTMLElement | null)?.blur();
      upperHandle.deactivate({ restoreFocus: false });
      // wait-reason: wait for zero-delay reclaim timer scheduled by deactivateActiveEntry
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
      expect(deepActiveElement(document) === lower.first).to.equal(true);

      upperHandle = activateOverlayStack({
        host: upper.host,
        panel: () => upper.panel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      (document.activeElement as HTMLElement | null)?.blur();
      upperHandle.deactivate({ restoreFocus: false });
      lowerHandle.deactivate({ restoreFocus: false });
      // wait-reason: wait for zero-delay reclaim timer to observe deactivated trap
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
      expect(lowerHandle.isActive()).to.equal(false);

      // 6. Delayed reclaim in a viewless document falls back to globalThis.setTimeout.
      const inertDoc = document.implementation.createHTMLDocument('inert-reclaim');
      const inertLower = createPanelHost(inertDoc);
      const inertUpper = createPanelHost(inertDoc);
      const inertLowerHandle = activateOverlayStack({
        host: inertLower.host,
        panel: () => inertLower.panel,
        modal: false,
        trapFocus: true,
        onEscape: () => undefined,
      });
      const inertUpperHandle = activateOverlayStack({
        host: inertUpper.host,
        panel: () => inertUpper.panel,
        modal: false,
        trapFocus: false,
        onEscape: () => undefined,
      });
      inertUpperHandle.deactivate({ restoreFocus: false });
      // wait-reason: wait for global setTimeout fallback in viewless document
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
      inertLowerHandle.deactivate({ restoreFocus: false });
    } finally {
      upperHandle?.deactivate({ restoreFocus: false });
      lowerHandle?.deactivate({ restoreFocus: false });
      upper.host.remove();
      lower.host.remove();
      outsideBtn.remove();
      moverBtn.remove();
    }
  });
});
