import { expect, nextFrame, waitUntil } from '@open-wc/testing';
import { deepActiveElementIn as deepActiveElement } from './active-element.js';
import { collectFocusableElements } from './focus-traversal.js';
import { activateOverlay } from './overlay-manager.js';
import { createOverlay, waitForCondition, LateAutofocusProbe } from '../../test/overlay-manager-fixtures.js';

afterEach(() => {
  document.querySelectorAll('[data-overlay], [data-overlay-background]').forEach((el) => el.remove());
});

it('retries a marked custom element whose controls render after the first autofocus pass', async () => {
  const overlay = createOverlay(document, 'late-autofocus-overlay');
  const lateHost = document.createElement('lr-late-autofocus-probe');
  lateHost.setAttribute('autofocus', '');
  lateHost.attachShadow({ mode: 'open' });
  overlay.panel.prepend(lateHost);
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    modal: false,
    onEscape: () => undefined,
  });
  try {
    expect(handle.focusAutofocus()).to.equal(false);
    const input = document.createElement('input');
    input.id = 'late-autofocus-descendant';
    lateHost.shadowRoot!.append(input);
    await waitUntil(() => deepActiveElement(document)?.id === 'late-autofocus-descendant', 'late control focused');
  } finally {
    handle.deactivate({ restoreFocus: false });
  }
});

it('restores a pre-existing overlay stack style after deactivation', () => {
  const overlay = createOverlay(document, 'styled-dialog');
  overlay.host.style.setProperty('--lr-overlay-stack-index', 'custom', 'important');
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
    modal: false,
  });

  expect(overlay.host.style.getPropertyValue('--lr-overlay-stack-index')).to.not.equal('custom');
  handle.deactivate({ restoreFocus: false });
  expect(overlay.host.style.getPropertyValue('--lr-overlay-stack-index')).to.equal('custom');
  expect(overlay.host.style.getPropertyPriority('--lr-overlay-stack-index')).to.equal('important');
});

it('preserves a newer external overlay stack style while retaining active stack ownership', async () => {
  const overlay = createOverlay(document, 'externally-restyled-dialog');
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
    modal: false,
  });

  overlay.host.style.setProperty('--lr-overlay-stack-index', 'external-latest', 'important');
  await waitForCondition(
    () => overlay.host.style.getPropertyValue('--lr-overlay-stack-index') !== 'external-latest',
    'the active overlay manager to retain stack-style ownership',
  );

  handle.deactivate({ restoreFocus: false });
  expect(overlay.host.style.getPropertyValue('--lr-overlay-stack-index')).to.equal('external-latest');
  expect(overlay.host.style.getPropertyPriority('--lr-overlay-stack-index')).to.equal('important');
});

it('takes a fresh stack-style baseline after suspension and document adoption', () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const overlay = createOverlay(document, 'adopted-restyled-dialog');
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
    modal: false,
  });

  try {
    handle.suspend();
    overlay.host.style.setProperty('--lr-overlay-stack-index', 'adopted-external', 'important');
    iframe.contentDocument!.body.append(overlay.host);
    handle.resume();
    expect(overlay.host.style.getPropertyValue('--lr-overlay-stack-index')).to.not.equal('adopted-external');

    handle.deactivate({ restoreFocus: false });
    expect(overlay.host.style.getPropertyValue('--lr-overlay-stack-index')).to.equal('adopted-external');
    expect(overlay.host.style.getPropertyPriority('--lr-overlay-stack-index')).to.equal('important');
  } finally {
    handle.deactivate({ restoreFocus: false });
    iframe.remove();
  }
});

it('skips visibility-hidden focus targets and focuses the next rendered target', () => {
  const overlay = createOverlay(document, 'dialog');
  overlay.first.style.visibility = 'hidden';
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
    modal: false,
  });

  handle.focusInitial();

  expect(deepActiveElement(document)?.textContent).to.equal('dialog last');
  handle.deactivate({ restoreFocus: false });
});

it('models each native radio group as one Tab stop', () => {
  const root = document.createElement('div');
  const unchecked = document.createElement('input');
  unchecked.type = 'radio';
  unchecked.name = 'choice';
  unchecked.dataset['radio'] = 'unchecked';
  const checked = document.createElement('input');
  checked.type = 'radio';
  checked.name = 'choice';
  checked.checked = true;
  checked.dataset['radio'] = 'checked';
  const otherGroup = document.createElement('input');
  otherGroup.type = 'radio';
  otherGroup.name = 'other';
  otherGroup.dataset['radio'] = 'other';
  const unnamed = document.createElement('input');
  unnamed.type = 'radio';
  unnamed.dataset['radio'] = 'unnamed';
  root.append(unchecked, checked, otherGroup, unnamed);
  document.body.append(root);

  const focusable = collectFocusableElements(root);

  expect(focusable.map((element) => element.dataset['radio'])).to.deep.equal(['checked', 'other', 'unnamed']);
  root.remove();
});

it('traverses fallback content of an unassigned slot', () => {
  const hostName = `overlay-slot-fallback-${Math.random().toString(36).slice(2)}`;
  customElements.define(
    hostName,
    class extends HTMLElement {
      constructor() {
        super();
        const shadow = this.attachShadow({ mode: 'open' });
        const slot = document.createElement('slot');
        const fallback = document.createElement('button');
        fallback.textContent = 'fallback';
        slot.append(fallback);
        shadow.append(slot);
      }
    },
  );
  const host = document.createElement(hostName);
  document.body.append(host);

  const focusable = collectFocusableElements(host);

  expect(focusable.length).to.equal(1);
  expect(focusable[0]!.textContent).to.equal('fallback');
  host.remove();
});

it('does not traverse slot fallback content when assigned text suppresses it', () => {
  const hostName = `overlay-slot-text-${Math.random().toString(36).slice(2)}`;
  customElements.define(
    hostName,
    class extends HTMLElement {
      constructor() {
        super();
        const shadow = this.attachShadow({ mode: 'open' });
        const slot = document.createElement('slot');
        const fallback = document.createElement('button');
        fallback.textContent = 'fallback';
        slot.append(fallback);
        shadow.append(slot);
      }
    },
  );
  const host = document.createElement(hostName);
  host.textContent = 'assigned text';
  document.body.append(host);
  const suppressedFallback = host.shadowRoot!.querySelector('button')!;
  suppressedFallback.checkVisibility = () => true;

  const focusable = collectFocusableElements(host);

  expect(focusable.length).to.equal(0);
  host.remove();
});

it('excludes an inert focus candidate from the collected list', () => {
  const root = document.createElement('div');
  const visible = document.createElement('button');
  visible.textContent = 'visible';
  const inertButton = document.createElement('button');
  inertButton.textContent = 'inert';
  inertButton.inert = true;
  root.append(visible, inertButton);
  document.body.append(root);

  const focusable = collectFocusableElements(root);

  expect(focusable.map((el) => el.textContent)).to.deep.equal(['visible']);
  root.remove();
});

function createScrollRegion(overflow: string, contentHeight: string): { root: HTMLDivElement; region: HTMLDivElement } {
  const root = document.createElement('div');
  const region = document.createElement('div');
  region.id = 'scroll-region';
  region.tabIndex = -1;
  region.style.overflow = overflow;
  region.style.blockSize = '40px';
  region.style.inlineSize = '80px';
  const filler = document.createElement('div');
  filler.style.blockSize = contentHeight;
  filler.textContent = 'prose';
  region.append(filler);
  root.append(region);
  document.body.append(root);
  return { root, region };
}

it('treats an overflowing scroll region as a tab stop even when its tabindex is negative', () => {
  const { root, region } = createScrollRegion('auto', '400px');
  try {
    const focusable = collectFocusableElements(root);
    expect(focusable.length).to.equal(1);
    expect(focusable[0]?.id).to.equal(region.id);
  } finally {
    root.remove();
  }
});

it('treats a horizontally overflowing auto region as a tab stop', () => {
  const root = document.createElement('div');
  const region = document.createElement('div');
  region.id = 'horizontal-scroll-region';
  region.tabIndex = -1;
  region.style.overflowX = 'auto';
  region.style.overflowY = 'hidden';
  region.style.inlineSize = '80px';
  region.style.blockSize = '40px';
  const filler = document.createElement('div');
  filler.style.inlineSize = '400px';
  filler.style.blockSize = '1px';
  region.append(filler);
  root.append(region);
  document.body.append(root);

  try {
    expect(region.scrollWidth, 'fixture must overflow horizontally').to.be.greaterThan(region.clientWidth);
    expect(collectFocusableElements(root).map((element) => element.id)).to.deep.equal(['horizontal-scroll-region']);
  } finally {
    root.remove();
  }
});

it('treats an explicit overflow:scroll region as a tab stop even without real overflow', () => {
  const { root, region } = createScrollRegion('scroll', '5px');
  try {
    const focusable = collectFocusableElements(root);
    expect(focusable.length).to.equal(1);
    expect(focusable[0]?.id).to.equal(region.id);
  } finally {
    root.remove();
  }
});

it('leaves a non-overflowing overflow:auto region out of the tab order', () => {
  const { root } = createScrollRegion('auto', '5px');
  try {
    expect(collectFocusableElements(root).length).to.equal(0);
  } finally {
    root.remove();
  }
});

it('honours tabindex="-1" on a natively focusable control even when it scrolls', () => {
  const root = document.createElement('div');
  const textarea = document.createElement('textarea');
  textarea.tabIndex = -1;
  textarea.style.overflow = 'auto';
  textarea.style.blockSize = '20px';
  textarea.value = 'line\n'.repeat(40);
  root.append(textarea);
  document.body.append(root);
  try {
    expect(textarea.scrollHeight, 'fixture must overflow').to.be.greaterThan(textarea.clientHeight);
    expect(collectFocusableElements(root).length).to.equal(0);
  } finally {
    root.remove();
  }
});

it('keeps a non-scrolling tabindex="-1" element out of the tab order', () => {
  const root = document.createElement('div');
  const panel = document.createElement('div');
  panel.tabIndex = -1;
  panel.style.overflow = 'visible';
  root.append(panel);
  document.body.append(root);
  try {
    expect(collectFocusableElements(root).length).to.equal(0);
  } finally {
    root.remove();
  }
});

it('reaches a dynamically overflowing middle scroll region in both Tab directions', () => {
  const overlay = createOverlay(document, 'middle-scroll-region');
  const { root, region } = createScrollRegion('auto', '5px');
  overlay.panel.insertBefore(region, overlay.last);
  root.remove();
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
  });
  const tab = (shiftKey = false): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', {
      key: 'Tab', shiftKey, bubbles: true, cancelable: true,
    });
    document.dispatchEvent(event);
    return event;
  };
  try {
    overlay.first.focus();
    expect(tab().defaultPrevented, 'short prose does not interrupt native Tab').to.be.false;

    const filler = region.firstElementChild as HTMLElement;
    filler.style.blockSize = '400px';
    expect(region.scrollHeight).to.be.greaterThan(region.clientHeight);
    expect(tab().defaultPrevented, 'Tab must reach the middle scrolling surface').to.be.true;
    expect(deepActiveElement(document)?.id).to.equal(region.id);

    overlay.last.focus();
    expect(tab(true).defaultPrevented, 'Shift+Tab must reach the same surface').to.be.true;
    expect(deepActiveElement(document)?.id).to.equal(region.id);

    filler.style.blockSize = '5px';
    overlay.first.focus();
    expect(tab().defaultPrevented, 'the short surface leaves the managed Tab order again').to.be.false;
  } finally {
    handle.deactivate({ restoreFocus: false });
    overlay.host.remove();
  }
});

it('keeps Tab inside a panel whose only stop is an overflowing scroll region', () => {
  const host = document.createElement('section');
  host.dataset['overlay'] = 'scroll-panel';
  const panel = document.createElement('div');
  panel.tabIndex = -1;
  const region = document.createElement('div');
  region.id = 'trapped-scroll-region';
  region.tabIndex = -1;
  region.style.overflow = 'auto';
  region.style.blockSize = '40px';
  const filler = document.createElement('div');
  filler.style.blockSize = '400px';
  region.append(filler);
  panel.append(region);
  host.append(panel);
  document.body.append(host);
  const handle = activateOverlay({ host, panel: () => panel, onEscape: () => undefined });
  try {
    panel.focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).to.be.true;
    expect((deepActiveElement(document) as HTMLElement | null)?.id).to.equal(region.id);
  } finally {
    handle.deactivate({ restoreFocus: false });
    host.remove();
  }
});

it('falls back to getClientRects when checkVisibility is unavailable on the element', () => {
  const root = document.createElement('div');
  const button = document.createElement('button');
  button.textContent = 'target';
  root.append(button);
  document.body.append(root);
  const original = button.checkVisibility;
  (button as unknown as { checkVisibility: typeof button.checkVisibility | undefined }).checkVisibility = undefined;
  try {
    const focusable = collectFocusableElements(root);
    expect(focusable.length).to.equal(1);
    expect(focusable[0]!.textContent).to.equal('target');
  } finally {
    button.checkVisibility = original;
    root.remove();
  }
});

it('no-ops focusInitial and ignores Tab when the panel is not yet rendered', () => {
  const host = document.createElement('section');
  document.body.append(host);
  const handle = activateOverlay({ host, panel: () => null, onEscape: () => undefined });

  expect(() => handle.focusInitial()).to.not.throw();

  const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  document.dispatchEvent(event);
  expect(event.defaultPrevented).to.be.false;

  handle.deactivate({ restoreFocus: false });
  host.remove();
});

it('wraps Tab (and Shift+Tab) to an edge focusable target when nothing is currently focused', () => {
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    onEscape: () => undefined,
    modal: false,
  });

  const dispatchWithNoActiveElement = (shiftKey: boolean) => {
    Object.defineProperty(document, 'activeElement', { configurable: true, get: () => null });
    try {
      const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
      document.dispatchEvent(event);
      return event;
    } finally {
      delete (document as unknown as { activeElement?: unknown }).activeElement;
    }
  };

  const forwardEvent = dispatchWithNoActiveElement(false);
  expect(forwardEvent.defaultPrevented).to.be.true;
  expect(deepActiveElement(document)?.textContent).to.equal('dialog first');

  overlay.first.blur();
  const backwardEvent = dispatchWithNoActiveElement(true);
  expect(backwardEvent.defaultPrevented).to.be.true;
  expect(deepActiveElement(document)?.textContent).to.equal('dialog last');

  handle.deactivate({ restoreFocus: false });
});

it('coalesces a second inert-update mutation batch that arrives before the first is applied', async () => {
  const background = document.createElement('main');
  background.dataset['overlayBackground'] = '';
  document.body.append(background);
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });

  const originalQueueMicrotask = globalThis.queueMicrotask;
  const captured: Array<() => void> = [];
  globalThis.queueMicrotask = (callback: () => void) => {
    captured.push(callback);
  };
  try {
    // A live mutation schedules the coalesced update, but since queueMicrotask is stubbed to only
    // capture (not run) it, the update never actually applies during this window.
    background.inert = false;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(captured.length).to.equal(1);

    // A second, independent mutation batch (a childList change) arrives while the first update is
    // still pending -- it must find the update already queued and fold into it rather than scheduling
    // a second one.
    const second = document.createElement('aside');
    second.dataset['overlayBackground'] = '';
    document.body.append(second);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(captured.length).to.equal(1);
  } finally {
    globalThis.queueMicrotask = originalQueueMicrotask;
  }

  // Manually flush the single captured update now that real scheduling is restored, so the module's
  // internal "update queued" flag and the background's inert state settle correctly for later tests.
  captured.forEach((callback) => callback());
  expect(background.inert).to.be.true;

  handle.deactivate({ restoreFocus: false });
});

it('coalesces two rapid same-element inert attribute changes into their final settled value', async () => {
  const background = document.createElement('main');
  background.dataset['overlayBackground'] = '';
  document.body.append(background);
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });

  // Two synchronous, same-tick toggles on the SAME element land in one MutationObserver batch as two
  // records; handleMutations must look ahead to the second record's outcome rather than react to the
  // (already-superseded) first one.
  background.inert = false;
  background.inert = true;
  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  expect(background.inert).to.be.true;
  handle.deactivate({ restoreFocus: false });
});

it('falls back to the global MutationObserver constructor for a document with no defaultView', () => {
  const detachedDoc = document.implementation.createHTMLDocument('detached');
  const host = detachedDoc.createElement('section');
  const panel = detachedDoc.createElement('div');
  panel.tabIndex = -1;
  host.append(panel);
  detachedDoc.body.append(host);

  expect(detachedDoc.defaultView).to.be.null;

  const handle = activateOverlay({ host, panel: () => panel, onEscape: () => undefined });
  expect(handle.isActive()).to.be.true;

  handle.deactivate({ restoreFocus: false });
});

it('returns an inert rendered-state handle when an SSR host has no owner document', () => {
  const host = {} as HTMLElement;
  const handle = activateOverlay({
    host,
    panel: () => null,
    onEscape: () => undefined,
    lockScroll: true,
    suspendWhenUnrendered: true,
  });

  expect(handle.isActive()).to.be.false;
  expect(handle.isTopmost()).to.be.false;
  expect(() => handle.focusInitial()).to.not.throw();
  expect(() => handle.deactivate()).to.not.throw();
});

it('skips inerting a non-HTMLElement sibling such as an SVG element', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  document.body.append(svg);
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });

  expect('inert' in svg).to.be.false;
  expect((svg as unknown as { inert?: boolean }).inert).to.not.be.true;

  handle.deactivate({ restoreFocus: false });
  svg.remove();
});

it('walks composed children through a slot when the overlay host is distributed light DOM', () => {
  const hostName = `overlay-slot-host-${Math.random().toString(36).slice(2)}`;
  customElements.define(
    hostName,
    class extends HTMLElement {
      constructor() {
        super();
        const shadow = this.attachShadow({ mode: 'open' });
        const slot = document.createElement('slot');
        shadow.append(slot);
      }
    },
  );
  const wrapper = document.createElement(hostName);
  const sibling = document.createElement('button');
  sibling.textContent = 'sibling';
  const overlay = createOverlay(document, 'dialog');
  wrapper.append(sibling, overlay.host);
  document.body.append(wrapper);

  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });

  expect(sibling.inert).to.be.true;

  handle.deactivate({ restoreFocus: false });
  wrapper.remove();
});

it('does not throw when restoring focus fails and no overlay remains in the stack', () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  trigger.focus();
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  handle.focusInitial();

  trigger.remove(); // the captured restore-focus target is no longer connected/focusable

  expect(() => handle.deactivate()).to.not.throw();
});

it('captures no return-focus target when nothing is focused at activation', () => {
  const overlay = createOverlay(document, 'dialog');
  Object.defineProperty(document, 'activeElement', { configurable: true, get: () => null });
  let handle: ReturnType<typeof activateOverlay>;
  try {
    handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  } finally {
    delete (document as unknown as { activeElement?: unknown }).activeElement;
  }
  expect(() => handle.deactivate()).to.not.throw();
});

it('no-ops suspend on an already-deactivated handle', () => {
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  handle.deactivate({ restoreFocus: false });

  expect(() => handle.suspend()).to.not.throw();
  expect(handle.isActive()).to.be.false;
});

it('no-ops a second consecutive suspend call while still active but unregistered', () => {
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  handle.suspend();

  expect(() => handle.suspend()).to.not.throw();
  expect(handle.isActive()).to.be.true;

  handle.resume();
  handle.deactivate({ restoreFocus: false });
});

it('ignores childList churn outside the allowed paths while a modal is open, yet inerts a new sibling', async () => {
  const background = document.createElement('main');
  background.dataset['overlayBackground'] = '';
  document.body.append(background);
  const overlay = createOverlay(document, 'dialog');
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  const originalQueueMicrotask = globalThis.queueMicrotask;
  let queued = 0;
  globalThis.queueMicrotask = (callback: () => void) => {
    queued += 1;
    originalQueueMicrotask(callback);
  };
  try {
    background.append(document.createElement('span'));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(queued, 'a deep unrelated mutation schedules no inert pass').to.equal(0);

    const sibling = document.createElement('aside');
    document.body.append(sibling);
    await waitUntil(() => sibling.inert);
    expect(queued).to.be.greaterThan(0);
    sibling.remove();
  } finally {
    globalThis.queueMicrotask = originalQueueMicrotask;
    handle.deactivate({ restoreFocus: false });
    background.remove();
  }
});

it('leaves a modified Escape chord to the application instead of dismissing', () => {
  const overlay = createOverlay(document, 'escape-chord');
  let escapes = 0;
  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    modal: false,
    trapFocus: false,
    onEscape: () => escapes++,
  });
  try {
    const prevented: boolean[] = [];
    for (const modifier of ['ctrlKey', 'altKey', 'metaKey'] as const) {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape', [modifier]: true });
      document.dispatchEvent(event);
      prevented.push(event.defaultPrevented);
    }
    expect(escapes).to.equal(0);
    expect(prevented).to.deep.equal([false, false, false]);
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape', shiftKey: true }));
    expect(escapes).to.equal(1);
  } finally {
    handle.deactivate({ restoreFocus: false });
    overlay.host.remove();
  }
});

it('yields topmost ownership, backdrop dismissal and initial focus to a native modal dialog above it', () => {
  const overlay = createOverlay(document, 'under-native');
  let backdrops = 0;
  const handle = activateOverlay({
    host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined, onBackdrop: () => backdrops++,
  });
  const dialog = document.createElement('dialog');
  const native = document.createElement('button');
  native.textContent = 'Native';
  dialog.append(native);
  document.body.append(dialog);
  try {
    expect(handle.isTopmost()).to.equal(true);
    // showModal() runs the dialog focusing steps, which focus its first control.
    dialog.showModal();
    expect(handle.isTopmost(), 'covered by the native modal').to.equal(false);
    expect(handle.dismissBackdrop()).to.equal(false);
    handle.focusInitial();
    expect(document.activeElement === native, 'focus stays in the native modal').to.equal(true);
    expect(backdrops).to.equal(0);
    dialog.close();
    expect(handle.isTopmost()).to.equal(true);
  } finally {
    if (dialog.open) dialog.close();
    handle.deactivate({ restoreFocus: false });
    dialog.remove();
    overlay.host.remove();
  }
});

it('inerts a light-DOM sibling appended to the shadow host that slots an open modal', async () => {
  const hostName = `overlay-slot-append-${Math.random().toString(36).slice(2)}`;
  customElements.define(hostName, class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' }).append(document.createElement('slot'));
    }
  });
  const wrapper = document.createElement(hostName);
  const overlay = createOverlay(document, 'slotted-append');
  wrapper.append(overlay.host);
  document.body.append(wrapper);
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  const added = document.createElement('button');
  try {
    wrapper.append(added);
    await waitUntil(() => added.inert, 'a sibling distributed into the same slot becomes inert');
  } finally {
    handle.deactivate({ restoreFocus: false });
    wrapper.remove();
  }
  expect(added.inert).to.equal(false);
});

it('keeps an open modal focusable when a shadow layout renames its slots', async () => {
  const wrapper = document.createElement('div');
  const root = wrapper.attachShadow({ mode: 'open' });
  root.innerHTML = '<section><slot name="panel"></slot></section><aside><slot name="other"></slot></aside>';
  const before = root.querySelector('section')!;
  const after = root.querySelector('aside')!;
  const overlay = createOverlay(document, 'redistributed');
  overlay.host.slot = 'panel';
  wrapper.append(overlay.host);
  document.body.append(wrapper);
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  try {
    await nextFrame();
    expect(after.inert).to.equal(true);
    before.querySelector('slot')!.name = 'other';
    after.querySelector('slot')!.name = 'panel';
    await nextFrame();
    expect(overlay.host.assignedSlot?.parentNode === after).to.equal(true);
    handle.focusInitial();
    expect(document.activeElement === overlay.first, 'the redistributed modal accepts focus').to.equal(true);
    expect(before.inert).to.equal(true);
  } finally {
    handle.deactivate({ restoreFocus: false });
    wrapper.remove();
  }
  expect(before.inert).to.equal(false);
  expect(after.inert).to.equal(false);
});

it('keeps an author inert write made in the same task the modal closes', () => {
  const background = document.createElement('main');
  background.dataset['overlayBackground'] = '';
  background.inert = true;
  document.body.append(background);
  const overlay = createOverlay(document, 'inert-drain');
  const handle = activateOverlay({ host: overlay.host, panel: () => overlay.panel, onEscape: () => undefined });
  try {
    background.inert = false;
    handle.deactivate({ restoreFocus: false });
    expect(background.inert).to.equal(false);
  } finally {
    handle.deactivate({ restoreFocus: false });
    background.remove();
    overlay.host.remove();
  }
});

customElements.define('h3c-late-autofocus-probe', LateAutofocusProbe);

it('retries initial autofocus for a custom element slotted into a shadow panel', async () => {
  const host = document.createElement('section');
  const panel = document.createElement('div');
  panel.tabIndex = -1;
  panel.append(document.createElement('slot'));
  host.attachShadow({ mode: 'open' }).append(panel);
  const probe = document.createElement('h3c-late-autofocus-probe');
  host.append(probe);
  document.body.append(host);
  const handle = activateOverlay({ host, panel: () => panel, onEscape: () => undefined });
  try {
    handle.focusInitial();
    await waitUntil(() => probe.shadowRoot?.activeElement?.localName === 'button', 'the late autofocus target takes focus');
  } finally {
    handle.deactivate({ restoreFocus: false });
    host.remove();
  }
});

it('recomputes modal inerting when a shadow-hosted overlay host, modalRoot or auxiliaryRoot moves into an inert container', async () => {
  // 1. Auxiliary root appended inside an already-inerted sibling container (not in allowedParents).
  const sidebar = document.createElement('aside');
  sidebar.dataset['overlayBackground'] = '';
  const sidebarOther = document.createElement('button');
  sidebarOther.textContent = 'Other sidebar button';
  sidebar.append(sidebarOther);
  document.body.append(sidebar);

  const overlay = createOverlay(document, 'moves-aux');
  const auxRoot = document.createElement('div');
  const auxButton = document.createElement('button');
  auxButton.textContent = 'Aux action';
  auxRoot.append(auxButton);

  const handle = activateOverlay({
    host: overlay.host,
    panel: () => overlay.panel,
    auxiliaryRoots: () => [auxRoot],
    onEscape: () => undefined,
  });
  try {
    expect(sidebar.inert, 'sibling container starts inert').to.equal(true);
    sidebar.append(auxRoot);
    await waitUntil(
      () => !sidebar.inert && sidebarOther.inert && !auxRoot.inert,
      'appending auxiliaryRoot into an inert container un-inerts its ancestor path',
    );
  } finally {
    handle.deactivate({ restoreFocus: false });
    sidebar.remove();
  }

  // 2. modalRoot inside a moved wrapper appended into an inert container.
  const modalBox = document.createElement('section');
  modalBox.dataset['overlayBackground'] = '';
  const modalBoxSibling = document.createElement('button');
  modalBox.append(modalBoxSibling);
  document.body.append(modalBox);

  const modalOverlay = createOverlay(document, 'moves-modal-root');
  const externalModalWrapper = document.createElement('div');
  const externalModalRoot = document.createElement('div');
  externalModalWrapper.append(externalModalRoot);

  const modalHandle = activateOverlay({
    host: modalOverlay.host,
    panel: () => externalModalRoot,
    modalRoot: () => externalModalRoot,
    onEscape: () => undefined,
  });
  try {
    expect(modalBox.inert).to.equal(true);
    modalBox.append(externalModalWrapper);
    await waitUntil(
      () => !modalBox.inert && modalBoxSibling.inert && !externalModalRoot.inert,
      'appending a subtree containing modalRoot un-inerts its ancestor path',
    );
  } finally {
    modalHandle.deactivate({ restoreFocus: false });
    modalBox.remove();
  }

  // 3. Shadow-hosted overlay host whose outer shadow wrapper is connected into a container outside allowedParents.
  const shellContainer = document.createElement('section');
  shellContainer.dataset['overlayBackground'] = '';
  const shellSibling = document.createElement('button');
  shellContainer.append(shellSibling);
  const pageSibling = document.createElement('button');
  pageSibling.dataset['overlayBackground'] = '';
  document.body.append(shellContainer, pageSibling);

  const shadowWrapper = document.createElement('div');
  const shadow = shadowWrapper.attachShadow({ mode: 'open' });
  const innerHost = document.createElement('section');
  const innerPanel = document.createElement('div');
  innerPanel.tabIndex = -1;
  innerHost.append(innerPanel);
  shadow.append(innerHost);

  const shadowHandle = activateOverlay({
    host: innerHost,
    panel: () => innerPanel,
    onEscape: () => undefined,
  });
  try {
    // Initially disconnected so allowedParents is empty; inserting shadowWrapper into shellContainer
    // requires composedContains(shadowWrapper, innerHost) to trigger inert recomputation.
    expect(shellSibling.inert).to.equal(false);
    shellContainer.append(shadowWrapper);
    await waitUntil(
      () => !shellContainer.inert && shellSibling.inert && pageSibling.inert && !shadowWrapper.inert,
      'inserting a shadow host containing entry.host recomputes modal inerting across the shadow boundary',
    );
  } finally {
    shadowHandle.deactivate({ restoreFocus: false });
    shadowWrapper.remove();
    shellContainer.remove();
    pageSibling.remove();
  }
});
