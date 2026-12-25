import { aTimeout, expect } from '@open-wc/testing';
import {
  beginInheritedContextUpdate,
  finishInheritedContextUpdate,
  observeInheritedContext,
  queueInheritedDirectionChange,
  recordInheritedDirectionRead,
  recordInheritedLocaleRead,
} from './inherited-context-observer.js';

// This module's ordinary reconnect/adoption/hostile-accessor/coalescing paths are already
// exercised at length, indirectly, through every direction/locale-sensitive test in
// src/internal/lyra-element.test.ts (every LyraElement subclass routes through
// observeInheritedContext()/recordInheritedDirectionRead()/recordInheritedLocaleRead()). This file
// adds direct unit coverage for the branches that style of integration test does not reach: the
// bfcache-persisted pagehide branch, no-active-subscription no-ops, and shared owner-lifecycle
// listener refcounting across more than one host in the same foreign document.

interface TestHost extends Element {
  requestUpdate(): unknown;
}

function foreignHost(document: Document): TestHost {
  const host = document.createElement('div') as unknown as TestHost;
  host.requestUpdate = () => {};
  document.body.append(host);
  return host;
}

it('is a safe no-op for a host that was never enrolled in observation', () => {
  const host = document.createElement('div');
  expect(() => queueInheritedDirectionChange(host)).not.to.throw();
  expect(() => recordInheritedDirectionRead(host, 'ltr')).not.to.throw();
  expect(() => recordInheritedLocaleRead(host, 'en')).not.to.throw();
});

it('ignores a persisted bfcache pagehide but releases the observer on a real unload pagehide', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const foreignWindow = frame.contentWindow!;
    const foreignDocument = frame.contentDocument!;
    const NativeMutationObserver = foreignWindow.MutationObserver;
    let disconnects = 0;
    class TrackingMutationObserver extends NativeMutationObserver {
      override disconnect(): void {
        disconnects += 1;
        super.disconnect();
      }
    }
    Object.defineProperty(foreignWindow, 'MutationObserver', {
      configurable: true,
      value: TrackingMutationObserver,
    });

    const host = foreignHost(foreignDocument);
    observeInheritedContext(host);
    recordInheritedDirectionRead(host, 'ltr');

    foreignWindow.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    expect(disconnects, 'a bfcache-persisted pagehide must not release the observer').to.equal(0);

    foreignWindow.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
    expect(disconnects, 'a real unload pagehide must release the observer').to.equal(1);
  } finally {
    frame.remove();
  }
});

it('shares one pagehide listener across hosts in the same owner document and only removes it after the last unsubscribes', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const foreignWindow = frame.contentWindow!;
    const foreignDocument = frame.contentDocument!;
    let addCalls = 0;
    let removeCalls = 0;
    const originalAdd = foreignWindow.addEventListener.bind(foreignWindow);
    const originalRemove = foreignWindow.removeEventListener.bind(foreignWindow);
    foreignWindow.addEventListener = ((type: string, ...rest: unknown[]) => {
      if (type === 'pagehide') addCalls += 1;
      return (originalAdd as (...args: unknown[]) => void)(type, ...rest);
    }) as typeof foreignWindow.addEventListener;
    foreignWindow.removeEventListener = ((type: string, ...rest: unknown[]) => {
      if (type === 'pagehide') removeCalls += 1;
      return (originalRemove as (...args: unknown[]) => void)(type, ...rest);
    }) as typeof foreignWindow.removeEventListener;

    const hostA = foreignHost(foreignDocument);
    const hostB = foreignHost(foreignDocument);
    const stopA = observeInheritedContext(hostA);
    recordInheritedDirectionRead(hostA, 'ltr');
    const stopB = observeInheritedContext(hostB);
    recordInheritedDirectionRead(hostB, 'ltr');

    expect(addCalls).to.equal(1);
    stopA();
    expect(removeCalls, 'the second host still needs the shared listener').to.equal(0);
    stopB();
    expect(removeCalls, 'the last host releases the shared listener').to.equal(1);
  } finally {
    frame.remove();
  }
});

it('rolls back document and prospective-slot observations when shadow-root setup fails', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const foreignWindow = frame.contentWindow!;
  const foreignDocument = frame.contentDocument!;
  const originalObserver = foreignWindow.MutationObserver;
  const shell = foreignDocument.body.appendChild(foreignDocument.createElement('div'));
  const root = shell.attachShadow({ mode: 'open' });
  const host = foreignHost(foreignDocument);
  shell.append(host);
  const originalAdd = root.addEventListener;
  const originalRemove = root.removeEventListener;
  let disconnects = 0;

  class HostileMutationObserver implements MutationObserver {
    disconnect(): void {
      disconnects += 1;
      throw new Error('disconnect unavailable');
    }
    observe(): void {}
    takeRecords(): MutationRecord[] {
      return [];
    }
  }

  try {
    Object.defineProperty(foreignWindow, 'MutationObserver', {
      configurable: true,
      value: HostileMutationObserver,
    });
    root.addEventListener = (() => {
      throw new Error('listener unavailable');
    }) as typeof root.addEventListener;
    root.removeEventListener = (() => {
      throw new Error('listener cleanup unavailable');
    }) as typeof root.removeEventListener;

    const stop = observeInheritedContext(host);
    expect(() => recordInheritedDirectionRead(host, 'ltr')).not.to.throw();
    expect(disconnects).to.equal(2);
    stop();
  } finally {
    root.addEventListener = originalAdd;
    root.removeEventListener = originalRemove;
    Object.defineProperty(foreignWindow, 'MutationObserver', {
      configurable: true,
      value: originalObserver,
    });
    frame.remove();
  }
});

it('contains owner pagehide listener installation and removal failures', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const foreignWindow = frame.contentWindow!;
  const foreignDocument = frame.contentDocument!;
  const originalAdd = foreignWindow.addEventListener;
  const originalRemove = foreignWindow.removeEventListener;
  try {
    foreignWindow.addEventListener = ((type: string, ...rest: unknown[]) => {
      if (type === 'pagehide') throw new Error('pagehide install unavailable');
      return (originalAdd as (...args: unknown[]) => void).call(foreignWindow, type, ...rest);
    }) as typeof foreignWindow.addEventListener;
    const installHost = foreignHost(foreignDocument);
    const stopInstall = observeInheritedContext(installHost);
    expect(() => recordInheritedDirectionRead(installHost, 'ltr')).not.to.throw();
    stopInstall();

    foreignWindow.addEventListener = originalAdd;
    const removalHost = foreignHost(foreignDocument);
    const stopRemoval = observeInheritedContext(removalHost);
    recordInheritedDirectionRead(removalHost, 'ltr');
    foreignWindow.removeEventListener = ((type: string, ...rest: unknown[]) => {
      if (type === 'pagehide') throw new Error('pagehide cleanup unavailable');
      return (originalRemove as (...args: unknown[]) => void).call(foreignWindow, type, ...rest);
    }) as typeof foreignWindow.removeEventListener;
    expect(() => stopRemoval()).not.to.throw();
  } finally {
    foreignWindow.addEventListener = originalAdd;
    foreignWindow.removeEventListener = originalRemove;
    frame.remove();
  }
});

it('contains hostile locale and direction resolution during observer delivery', async () => {
  const frame = document.body.appendChild(document.createElement('iframe'));
  const foreignDocument = frame.contentDocument!;
  const wrapper = foreignDocument.body.appendChild(foreignDocument.createElement('div'));
  const host = foreignHost(foreignDocument);
  wrapper.append(host);
  let updates = 0;
  host.requestUpdate = () => updates++;
  const stop = observeInheritedContext(host);
  recordInheritedLocaleRead(host, 'en');
  recordInheritedDirectionRead(host, 'ltr');
  try {
    wrapper.setAttribute('lang', 'fr');
    Object.defineProperty(foreignDocument, 'documentElement', {
      configurable: true,
      get() {
        throw new Error('document unavailable');
      },
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(updates).to.equal(0);
  } finally {
    stop();
    frame.remove();
  }
});

it('rebinds direction observation when an unassigned light child gains a slot', async () => {
  const shell = document.body.appendChild(document.createElement('div'));
  const root = shell.attachShadow({ mode: 'open' });
  const host = foreignHost(document);
  shell.append(host);
  const stop = observeInheritedContext(host);
  try {
    recordInheritedDirectionRead(host, 'ltr');
    root.append(document.createElement('slot'));
    await Promise.resolve();
    await Promise.resolve();
    expect(host.assignedSlot === root.querySelector('slot')).to.equal(true);
  } finally {
    stop();
    shell.remove();
  }
});

it('replaces an active subscription and leaves both stop callbacks idempotent', () => {
  const host = foreignHost(document);
  const firstStop = observeInheritedContext(host);
  recordInheritedLocaleRead(host, 'en');
  recordInheritedDirectionRead(host, 'ltr');
  const secondStop = observeInheritedContext(host);

  expect(() => {
    firstStop();
    recordInheritedLocaleRead(host, 'en');
    recordInheritedDirectionRead(host, 'ltr');
    secondStop();
    secondStop();
  }).not.to.throw();
  host.remove();
});

it('contains slot-listener cleanup failures and handles a detached element root', () => {
  const detachedRoot = document.createElement('section');
  const detached = document.createElement('div') as unknown as TestHost;
  detached.requestUpdate = () => {};
  detachedRoot.append(detached);
  const stopDetached = observeInheritedContext(detached);
  expect(() => recordInheritedDirectionRead(detached, 'ltr')).not.to.throw();
  stopDetached();

  const shell = document.body.appendChild(document.createElement('div'));
  const root = shell.attachShadow({ mode: 'open' });
  const host = foreignHost(document);
  shell.append(host);
  const originalRemove = root.removeEventListener;
  const stop = observeInheritedContext(host);
  recordInheritedDirectionRead(host, 'ltr');
  root.removeEventListener = (() => {
    throw new Error('slot listener cleanup unavailable');
  }) as typeof root.removeEventListener;
  try {
    expect(() => stop()).not.to.throw();
  } finally {
    root.removeEventListener = originalRemove;
    shell.remove();
  }
});

it('uses the live inherited baseline after a render is aborted', async () => {
  const wrapper = document.body.appendChild(document.createElement('div'));
  const host = foreignHost(document);
  wrapper.append(host);
  let updates = 0;
  host.requestUpdate = () => updates++;
  const stop = observeInheritedContext(host);
  try {
    beginInheritedContextUpdate(host);
    recordInheritedLocaleRead(host, 'en');
    recordInheritedDirectionRead(host, 'ltr');
    finishInheritedContextUpdate(host);

    wrapper.setAttribute('lang', 'fr');
    wrapper.setAttribute('dir', 'rtl');
    await Promise.resolve();
    await Promise.resolve();
    expect(updates).to.equal(0);
  } finally {
    stop();
    wrapper.remove();
  }
});

async function flushObserverDelivery(): Promise<void> {
  for (let turn = 0; turn < 4; turn++) await Promise.resolve();
}

it('ignores shadow-root child-list changes that cannot move a slot', async () => {
  const shell = document.body.appendChild(document.createElement('div'));
  const root = shell.attachShadow({ mode: 'open' });
  const container = root.appendChild(document.createElement('div'));
  const hosts = Array.from({ length: 20 }, () => {
    const host = document.createElement('div') as unknown as TestHost;
    host.requestUpdate = () => {};
    container.append(host);
    return host;
  });
  const stops = hosts.map((host) => observeInheritedContext(host));
  for (const host of hosts) recordInheritedDirectionRead(host, 'ltr');
  await flushObserverDelivery();
  const originalGetComputedStyle = window.getComputedStyle;
  let directionReads = 0;
  window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
    if (hosts.includes(element as unknown as TestHost)) directionReads += 1;
    return originalGetComputedStyle.call(window, element, pseudo);
  }) as typeof window.getComputedStyle;
  try {
    // A re-rendered list: rows inserted, moved and removed around the hosts, never a slot.
    for (let row = 0; row < 10; row++) container.append(document.createElement('span'));
    container.prepend(container.lastElementChild!);
    container.querySelector('span')!.remove();
    await flushObserverDelivery();
  } finally {
    window.getComputedStyle = originalGetComputedStyle;
    for (const stop of stops) stop();
    shell.remove();
  }
  expect(directionReads).to.equal(0);
});

it('re-resolves direction when a removed slot drops its host back to the shadow host', async () => {
  const shell = document.body.appendChild(document.createElement('div'));
  shell.style.direction = 'ltr';
  const root = shell.attachShadow({ mode: 'open' });
  const wrapper = root.appendChild(document.createElement('div'));
  wrapper.style.direction = 'rtl';
  wrapper.append(document.createElement('slot'));
  const host = document.createElement('div') as unknown as TestHost;
  let updates = 0;
  host.requestUpdate = () => {
    updates += 1;
  };
  shell.append(host);
  const stop = observeInheritedContext(host);
  try {
    expect(getComputedStyle(host).direction).to.equal('rtl');
    recordInheritedDirectionRead(host, 'rtl');
    await flushObserverDelivery();
    wrapper.remove();
    await flushObserverDelivery();
    expect(updates, 'the unassigned host no longer inherits the slot wrapper direction').to.equal(1);
  } finally {
    stop();
    shell.remove();
  }
});

it('rebinds direction when an unassigned light ancestor of the host gains a slot', async () => {
  const shell = document.body.appendChild(document.createElement('div'));
  const root = shell.attachShadow({ mode: 'open' });
  const wrapper = shell.appendChild(document.createElement('div'));
  const host = document.createElement('div') as unknown as TestHost;
  let updates = 0;
  host.requestUpdate = () => { updates += 1; };
  wrapper.append(host);
  const stop = observeInheritedContext(host);
  try {
    recordInheritedDirectionRead(host, 'ltr');
    const rtl = root.appendChild(document.createElement('div'));
    rtl.setAttribute('dir', 'rtl');
    rtl.append(document.createElement('slot'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(wrapper.assignedSlot === rtl.firstChild).to.equal(true);
    expect(updates, 'the host re-renders for the direction its new slot gives it').to.equal(1);
  } finally {
    stop();
    shell.remove();
  }
});

it('retires a root observation and removes its slotchange listener before releasing the observer', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  let stopB: (() => void) | undefined;
  try {
    const foreignWindow = frame.contentWindow!;
    const foreignDocument = frame.contentDocument!;
    const NativeMutationObserver = foreignWindow.MutationObserver;
    const shell = foreignDocument.body.appendChild(foreignDocument.createElement('div'));
    const root = shell.attachShadow({ mode: 'open' });
    const wrapper = root.appendChild(foreignDocument.createElement('div'));
    const hostA = wrapper.appendChild(foreignDocument.createElement('div')) as unknown as TestHost;
    const hostB = wrapper.appendChild(foreignDocument.createElement('div')) as unknown as TestHost;
    hostA.requestUpdate = () => {};
    let updatesB = 0;
    hostB.requestUpdate = () => { updatesB += 1; };

    const events: string[] = [];
    const originalRemove = root.removeEventListener.bind(root);
    root.removeEventListener = ((type: string, ...rest: unknown[]) => {
      if (type === 'slotchange') events.push('remove-slotchange');
      return (originalRemove as (...args: unknown[]) => void)(type, ...rest);
    }) as typeof root.removeEventListener;

    let reentered = false;
    class ReentrantMutationObserver extends NativeMutationObserver {
      override disconnect(): void {
        events.push('disconnect');
        super.disconnect();
        if (!reentered) {
          reentered = true;
          stopB = observeInheritedContext(hostB);
          recordInheritedDirectionRead(hostB, 'ltr');
        }
      }
    }
    Object.defineProperty(foreignWindow, 'MutationObserver', {
      configurable: true,
      value: ReentrantMutationObserver,
    });

    const stopA = observeInheritedContext(hostA);
    recordInheritedDirectionRead(hostA, 'ltr');
    await flushObserverDelivery();

    stopA();
    expect(reentered, 'teardown triggered re-entrant subscription during observer release').to.equal(true);
    expect(events.slice(0, 2), 'slotchange listener must detach before observer release').to.deep.equal([
      'remove-slotchange',
      'disconnect',
    ]);

    wrapper.setAttribute('dir', 'rtl');
    await flushObserverDelivery();
    expect(updatesB, 're-entrantly subscribed host must keep receiving mutations').to.equal(1);
  } finally {
    stopB?.();
    frame.remove();
  }
});

it('ignores unrelated ancestor inline style writes without computing style, while still reacting to direction writes', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  let stop: (() => void) | undefined;
  try {
    const foreignWindow = frame.contentWindow!;
    const foreignDocument = frame.contentDocument!;
    const wrapper = foreignDocument.createElement('div');
    const host = foreignDocument.createElement('div') as unknown as TestHost;
    let updates = 0;
    host.requestUpdate = () => {
      updates += 1;
    };
    wrapper.append(host);
    foreignDocument.body.append(wrapper);

    stop = observeInheritedContext(host);
    recordInheritedDirectionRead(host, 'ltr');
    await flushObserverDelivery();

    let computedStyleReads = 0;
    const originalGetComputedStyle = foreignWindow.getComputedStyle.bind(foreignWindow);
    foreignWindow.getComputedStyle = ((el: Element, pseudo?: string | null) => {
      computedStyleReads += 1;
      return originalGetComputedStyle(el, pseudo);
    }) as typeof foreignWindow.getComputedStyle;

    // Scroll-lock and overlay-stack inline styles cannot change inherited direction.
    foreignDocument.documentElement.style.overflow = 'hidden';
    foreignDocument.documentElement.style.paddingInlineEnd = '15px';
    wrapper.style.setProperty('--lr-overlay-stack-index', '1000');
    await flushObserverDelivery();
    expect(computedStyleReads, 'non-direction inline styles must not trigger getComputedStyle').to.equal(0);
    expect(updates).to.equal(0);

    // An actual direction inline style write still invalidates the host.
    wrapper.style.direction = 'rtl';
    await flushObserverDelivery();
    expect(updates).to.equal(1);
  } finally {
    stop?.();
    frame.remove();
  }
});

describe('reads outside an update', () => {
  it('re-validates a control when an ancestor locale changes away and back', async () => {
    await import('../components/lr-textarea.js');
    const { registerLyraLocale } = await import('./localization-runtime.js');
    registerLyraLocale('x-late-read-fr', { fieldRequired: 'Champ obligatoire' });
    registerLyraLocale('x-late-read-en', { fieldRequired: 'Required field' });
    const container = document.createElement('div');
    container.lang = 'x-late-read-en';
    const field = document.createElement('lr-textarea') as HTMLElement & { required: boolean; validationMessage: string; updateComplete: Promise<unknown> };
    field.required = true;
    field.setAttribute('label', 'Bio');
    container.append(field);
    document.body.append(container);
    const settled = async (): Promise<void> => {
      await flushObserverDelivery();
      await field.updateComplete;
      await flushObserverDelivery();
    };
    try {
      await settled();
      expect(field.validationMessage).to.equal('Required field');
      for (const [lang, message] of [['x-late-read-fr', 'Champ obligatoire'], ['x-late-read-en', 'Required field'], ['x-late-read-fr', 'Champ obligatoire']]) {
        container.lang = lang!;
        await settled();
        expect(field.validationMessage, lang).to.equal(message);
      }
    } finally {
      container.remove();
    }
  });

  for (const mounted of ['earlier', 'in the same task'] as const) {
    for (const first of ['<html lang>', 'setLyraLocale()'] as const) {
      it(`re-localizes a control mounted ${mounted} when ${first} changes first`, async () => {
        await import('../components/lr-input.js');
        const { getLyraLocale, registerLyraLocale, setLyraLocale } = await import('./localization-runtime.js');
        const root = document.documentElement;
        const previousLang = root.getAttribute('lang');
        const previousLocale = getLyraLocale();
        const box = document.createElement('div');
        document.body.append(box);
        // An observer already due delivers the change before the control's first render.
        const pageObserver = new MutationObserver(() => {});
        pageObserver.observe(root, { attributes: true });
        try {
          root.toggleAttribute('data-page-ready', true);
          root.removeAttribute('lang');
          setLyraLocale('');
          registerLyraLocale('x-page-fr', { fieldRequired: 'Champ obligatoire' });
          // Parsed markup reads its locale while it upgrades, before it connects.
          box.innerHTML = '<lr-input label="Email" required></lr-input>';
          const field = box.firstElementChild as HTMLElement & { validationMessage: string; effectiveLocale: string };
          if (mounted === 'earlier') {
            await aTimeout(20);
            expect(field.validationMessage).to.equal('This field is required.');
          }
          const steps = [() => { root.lang = 'x-page-fr'; }, () => setLyraLocale('x-page-fr')];
          for (const step of first === '<html lang>' ? steps : steps.reverse()) step();
          // A read outside an update already sees the new locale; it must not hide the change.
          expect(field.effectiveLocale).to.be.a('string');
          await aTimeout(20);
          expect(field.validationMessage).to.equal('Champ obligatoire');
          expect(field.shadowRoot!.querySelector('[data-required-description]')!.textContent).to.equal('Champ obligatoire');
        } finally {
          pageObserver.disconnect();
          root.removeAttribute('data-page-ready');
          box.remove();
          if (previousLang === null) root.removeAttribute('lang');
          else root.lang = previousLang;
          setLyraLocale(previousLocale);
        }
      });
    }
  }

  for (const mounted of ['earlier', 'in the same task'] as const) {
    it(`re-renders an element mounted ${mounted} when an ancestor dir changes before an outside read`, async () => {
      const { LyraElement } = await import('./lyra-element.js');
      class DirectionProbe extends LyraElement {
        get current(): string { return this.effectiveDirection; }
        // A form control reads its context this way, revalidating while parsed markup upgrades.
        override attributeChangedCallback(name: string, previous: string | null, value: string | null): void {
          super.attributeChangedCallback(name, previous, value);
          void this.effectiveDirection;
        }
        override render(): string { return this.effectiveDirection; }
      }
      if (!customElements.get('x-direction-probe')) customElements.define('x-direction-probe', DirectionProbe);
      const box = document.createElement('div');
      document.body.append(box);
      const pageObserver = new MutationObserver(() => {});
      pageObserver.observe(box, { attributes: true });
      try {
        box.toggleAttribute('data-page-ready', true);
        box.innerHTML = '<x-direction-probe locale="en"></x-direction-probe>';
        const probe = box.firstElementChild as DirectionProbe;
        expect(probe.current).to.equal('ltr');
        if (mounted === 'earlier') await aTimeout(20);
        box.dir = 'rtl';
        expect(probe.current).to.be.a('string');
        await aTimeout(20);
        expect(probe.shadowRoot!.textContent).to.equal('rtl');
      } finally {
        pageObserver.disconnect();
        box.remove();
      }
    });
  }
});
