import { expect, fixture, html, aTimeout, waitUntil } from '@open-wc/testing';

import type { ReactiveController } from 'lit';
import { bindInheritedContextForTest } from '../../test/lazy-runtime-bindings.js';
import { observeInheritedContext, recordInheritedLocaleRead } from './inherited-context-observer.js';
import { THEME_ATTRIBUTES } from './theme-observation.js';
import { ThemeWatcher } from './theme-watcher.js';
import { activeDisconnects, makeHost, THEME_HUB_KEY, type TestableThemeHub, hubForRealm } from '../../test/theme-watcher-fixtures.js';

bindInheritedContextForTest();

afterEach(() => {
  for (const disconnect of [...activeDisconnects]) disconnect();
  activeDisconnects.clear();
});

describe('ThemeWatcher shared observation', () => {
  it("observes only stylesheet-carrier attributes in a host's own shadow root until a nested watcher needs ancestry", async () => {
    const OriginalObserver = window.MutationObserver;
    const filters = new Map<Node, readonly string[] | undefined>();
    window.MutationObserver = class extends OriginalObserver {
      override observe(target: Node, options?: MutationObserverInit) {
        filters.set(target, options?.attributes ? options.attributeFilter ?? ['*'] : []);
        super.observe(target, options);
      }
    };
    const outer = await makeHost();
    const shadow = outer.host.attachShadow({ mode: 'open' });
    new ThemeWatcher(outer.host, () => {});
    try {
      outer.connect();
      expect(filters.get(shadow)).to.not.include('style');
      expect(filters.get(shadow)).to.not.include('class');
      expect(filters.get(shadow)).to.include('media');
      const inner = shadow.appendChild(document.createElement('div'));
      const controllers: ReactiveController[] = [];
      const innerHost = Object.assign(inner, {
        addController: (c: ReactiveController) => controllers.push(c),
        removeController() {}, requestUpdate() {}, updateComplete: Promise.resolve(true),
      });
      new ThemeWatcher(innerHost, () => {});
      controllers.forEach((c) => c.hostConnected?.());
      expect(filters.get(shadow)).to.include('style');
      controllers.forEach((c) => c.hostDisconnected?.());
      expect(filters.get(shadow)).to.not.include('style');
    } finally {
      window.MutationObserver = OriginalObserver;
      outer.disconnect();
    }
  });

  it('shares one MutationObserver per observed root across every watcher of a realm', async () => {
    const OriginalObserver = window.MutationObserver;
    let constructed = 0;
    window.MutationObserver = class extends OriginalObserver {
      constructor(callback: MutationCallback) {
        super(callback);
        constructed += 1;
      }
    };
    const hosts = await Promise.all([makeHost(), makeHost(), makeHost(), makeHost()]);
    const calls = hosts.map(() => 0);
    hosts.forEach(({ host }, index) => new ThemeWatcher(host, () => (calls[index] = (calls[index] ?? 0) + 1)));
    try {
      hosts.forEach(({ connect }) => connect());
      expect(constructed, 'four light-DOM watchers share the document observer').to.be.at.most(1);
      document.body.setAttribute('data-theme', 'shared-observer');
      await aTimeout(0);
      expect(calls).to.deep.equal([1, 1, 1, 1]);
    } finally {
      window.MutationObserver = OriginalObserver;
      document.body.removeAttribute('data-theme');
      hosts.forEach(({ disconnect }) => disconnect());
    }
  });

  it('shares a foreign document observer with locale readers until the last owner disconnects', async () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const realm = frame.contentWindow!;
    const doc = frame.contentDocument!;
    const OriginalObserver = realm.MutationObserver;
    let constructed = 0;
    let disconnects = 0;
    realm.MutationObserver = class extends OriginalObserver {
      constructor(callback: MutationCallback) {
        super(callback);
        constructed++;
      }
      override disconnect(): void {
        disconnects++;
        super.disconnect();
      }
    };
    const { host, connect, disconnect } = await makeHost(doc);
    const stop = observeInheritedContext(host);
    try {
      doc.body.lang = 'en';
      recordInheritedLocaleRead(host, 'en');
      let changes = 0;
      new ThemeWatcher(host, () => { changes++; });
      connect();
      expect(constructed).to.equal(1);
      stop();
      doc.body.setAttribute('data-theme', 'shared');
      await aTimeout(0);
      expect(changes).to.equal(1);
      expect(disconnects).to.equal(0);
      disconnect();
      expect(disconnects).to.equal(1);
    } finally {
      stop();
      disconnect();
      realm.MutationObserver = OriginalObserver;
      frame.remove();
    }
  });

  it('subscribes each media query once per realm however many watchers need it', async () => {
    const originalMatchMedia = window.matchMedia;
    const requested = new Map<string, number>();
    window.matchMedia = ((query: string) => {
      requested.set(query, (requested.get(query) ?? 0) + 1);
      return originalMatchMedia.call(window, query);
    }) as typeof matchMedia;
    const hosts = await Promise.all([makeHost(), makeHost(), makeHost()]);
    hosts.forEach(({ host }) => new ThemeWatcher(host, () => {}));
    try {
      hosts.forEach(({ connect }) => connect());
      expect(requested.get('(prefers-color-scheme: dark)')).to.equal(1);
      expect(requested.get('(forced-colors: active)')).to.equal(1);
    } finally {
      hosts.forEach(({ disconnect }) => disconnect());
      window.matchMedia = originalMatchMedia;
    }
  });

  it('collects stylesheet media queries once per root instead of once per watcher', async () => {
    const style = document.createElement('style');
    style.textContent = '@media (min-width: 4321px) { :root { --lr-theme-test: 1; } }';
    document.head.append(style);
    const rulesDescriptor = Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'cssRules')!;
    let ruleReads = 0;
    const hosts = await Promise.all([makeHost(), makeHost(), makeHost(), makeHost()]);
    hosts.forEach(({ host }) => new ThemeWatcher(host, () => {}));
    try {
      Object.defineProperty(CSSStyleSheet.prototype, 'cssRules', {
        ...rulesDescriptor,
        get(this: CSSStyleSheet) {
          if (this === style.sheet) ruleReads += 1;
          return rulesDescriptor.get!.call(this);
        },
      });
      hosts.forEach(({ connect }) => connect());
      expect(ruleReads).to.be.at.most(1);
    } finally {
      Object.defineProperty(CSSStyleSheet.prototype, 'cssRules', rulesDescriptor);
      hosts.forEach(({ disconnect }) => disconnect());
      style.remove();
    }
  });

  it('does not walk any watcher ancestry for a style write outside every watched path', async () => {
    const hosts = await Promise.all([makeHost(), makeHost(), makeHost()]);
    const unrelated = document.body.appendChild(document.createElement('div'));
    const slotDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'assignedSlot')!;
    let hostWalks = 0;
    let calls = 0;
    hosts.forEach(({ host }) => new ThemeWatcher(host, () => calls++));
    try {
      hosts.forEach(({ connect }) => connect());
      await aTimeout(0);
      for (const { host } of hosts) {
        Object.defineProperty(host, 'assignedSlot', {
          configurable: true,
          get(this: Element) {
            hostWalks += 1;
            return slotDescriptor.get!.call(this);
          },
        });
      }
      unrelated.style.setProperty('--lr-theme-test', 'elsewhere');
      unrelated.setAttribute('class', 'elsewhere');
      await aTimeout(0);
      expect(calls).to.equal(0);
      expect(hostWalks).to.equal(0);
    } finally {
      for (const { host } of hosts) delete (host as unknown as Record<string, unknown>)['assignedSlot'];
      unrelated.remove();
      hosts.forEach(({ disconnect }) => disconnect());
    }
  });

  it('follows a slot reassignment: re-reads the theme and observes the new ancestry', async () => {
    const { host, connect, disconnect } = await makeHost();
    const shell = document.body.appendChild(document.createElement('div'));
    const root = shell.attachShadow({ mode: 'open' });
    const first = root.appendChild(document.createElement('div'));
    const second = root.appendChild(document.createElement('div'));
    first.append(Object.assign(document.createElement('slot'), { name: 'a' }));
    second.append(Object.assign(document.createElement('slot'), { name: 'b' }));
    host.slot = 'a';
    shell.append(host);
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      await aTimeout(0);
      calls = 0;
      host.slot = 'b';
      await aTimeout(0);
      expect(calls, 'a reassignment changes what the host inherits').to.equal(1);
      second.setAttribute('data-theme', 'dark');
      await aTimeout(0);
      expect(calls).to.equal(2);
      first.setAttribute('data-theme', 'dark');
      await aTimeout(0);
      expect(calls, 'the previous slot no longer styles the host').to.equal(2);
    } finally {
      disconnect();
      shell.remove();
    }
  });

  it('stops notifying through a removed slot once the host falls back to its shadow host', async () => {
    const { host, connect, disconnect } = await makeHost();
    const shell = document.body.appendChild(document.createElement('div'));
    const root = shell.attachShadow({ mode: 'open' });
    const wrapper = root.appendChild(document.createElement('div'));
    wrapper.append(document.createElement('slot'));
    shell.append(host);
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      await aTimeout(0);
      calls = 0;
      wrapper.remove();
      await aTimeout(0);
      expect(calls, 'an unslotted host renders no theme to re-read').to.equal(0);
      wrapper.setAttribute('data-theme', 'dark');
      await aTimeout(0);
      expect(calls).to.equal(0);
      shell.setAttribute('data-theme', 'dark');
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      disconnect();
      shell.remove();
    }
  });

  it('observes but does not re-read the theme when an unslotted host first renders into a slot', async () => {
    const { host, connect, disconnect } = await makeHost();
    const outer = document.body.appendChild(document.createElement('div'));
    const fallback = outer.attachShadow({ mode: 'open' }).appendChild(document.createElement('slot'));
    const shell = fallback.appendChild(document.createElement('div'));
    const shellRoot = shell.attachShadow({ mode: 'open' });
    shell.append(host);
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      const wrapper = shellRoot.appendChild(document.createElement('div'));
      wrapper.append(document.createElement('slot'));
      // Fallback content changes fire slotchange in the observed outer root, as a transcript does.
      fallback.append(document.createElement('span'));
      await aTimeout(0);
      expect(calls, 'the host rendered no theme before its slot existed').to.equal(0);
      wrapper.setAttribute('data-theme', 'dark');
      await aTimeout(0);
      expect(calls, 'the new ancestry is observed').to.equal(1);
    } finally {
      disconnect();
      outer.remove();
    }
  });
});

describe('ThemeWatcher inline root writes', () => {
  it('coalesces many inline writes on the root without enumerating or walking any stylesheet', async () => {
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    const root = document.documentElement;
    const unrelated = document.body.appendChild(document.createElement('div'));
    const sheetsDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'styleSheets')!;
    const rulesDescriptor = Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'cssRules')!;
    const reads = { styleSheets: 0, cssRules: 0 };
    try {
      connect();
      await aTimeout(0);
      calls = 0;
      Object.defineProperty(Document.prototype, 'styleSheets', {
        ...sheetsDescriptor,
        get(this: Document) {
          reads.styleSheets += 1;
          return sheetsDescriptor.get!.call(this);
        },
      });
      Object.defineProperty(CSSStyleSheet.prototype, 'cssRules', {
        ...rulesDescriptor,
        get(this: CSSStyleSheet) {
          reads.cssRules += 1;
          return rulesDescriptor.get!.call(this);
        },
      });
      for (let index = 0; index < 90; index += 1) root.style.setProperty(`--lr-theme-watcher-probe-${index}`, `${index}px`);
      await aTimeout(0);
      expect(calls).to.equal(1);
      expect(reads).to.deep.equal({ styleSheets: 0, cssRules: 0 });

      unrelated.style.setProperty('--lr-theme-watcher-probe', '1px');
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      Object.defineProperty(Document.prototype, 'styleSheets', sheetsDescriptor);
      Object.defineProperty(CSSStyleSheet.prototype, 'cssRules', rulesDescriptor);
      for (let index = 0; index < 90; index += 1) root.style.removeProperty(`--lr-theme-watcher-probe-${index}`);
      unrelated.remove();
      disconnect();
    }
  });

  it('still refreshes media subscriptions for a stylesheet mutation queued behind an inline write', async () => {
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    const originalSheets = document.adoptedStyleSheets;
    const sheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [...originalSheets, sheet];
    const originalMatchMedia = window.matchMedia;
    const requested: string[] = [];
    window.matchMedia = ((query: string) => {
      requested.push(query);
      return originalMatchMedia.call(window, query);
    }) as typeof matchMedia;
    try {
      connect();
      await aTimeout(0);
      calls = 0;
      requested.length = 0;
      // Same microtask: an inline write queues without a media refresh, then a rule arrives.
      document.documentElement.style.setProperty('--lr-theme-watcher-probe', '1px');
      sheet.insertRule('@media (min-width: 12345px) { :root { --lr-theme-watcher-probe: 2px; } }');
      await aTimeout(0);
      expect(calls).to.equal(1);
      expect(requested).to.include('(min-width: 12345px)');
    } finally {
      window.matchMedia = originalMatchMedia;
      document.documentElement.style.removeProperty('--lr-theme-watcher-probe');
      document.adoptedStyleSheets = originalSheets;
      disconnect();
    }
  });
});

it('skips hub dispatch for inline declarations while retaining rule dispatch', async () => {
  const { host, connect } = await makeHost();
  new ThemeWatcher(host, () => {});
  connect();
  const hub = hubForRealm(window) as TestableThemeHub & { subscribers: Set<(subject?: unknown) => void> };
  let calls = 0;
  const subscriber = () => { calls++; };
  hub.subscribers.add(subscriber);
  const style = document.createElement('style');
  try {
    host.style.setProperty('--test', 'red');
    host.style.removeProperty('--test');
    host.style.cssText = '--test: blue';
    expect(calls).to.equal(0);
    style.textContent = ':root { --test: red; }';
    document.head.append(style);
    (style.sheet!.cssRules[0] as CSSStyleRule).style.setProperty('--test', 'blue');
    expect(calls).to.equal(1);
  } finally {
    hub.subscribers.delete(subscriber);
    style.remove();
  }
});

describe('ThemeWatcher shared observation edges', () => {
  it('joins a hub another realm\'s copy created with its own Set', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameWindow = iframe.contentWindow as Window & typeof globalThis;
    const subscribers = new frameWindow.Set<unknown>();
    Object.defineProperty(frameWindow, THEME_HUB_KEY, {
      configurable: false,
      enumerable: false,
      writable: false,
      value: { schemaVersion: 1, subscribers, patches: new frameWindow.Array(), installed: false, realm: frameWindow },
    });
    const watched = await makeHost(iframe.contentDocument!);
    new ThemeWatcher(watched.host, () => {});
    try {
      watched.connect();
      expect(subscribers.size, 'the shared hub carries the subscription').to.equal(1);
    } finally {
      watched.disconnect();
      iframe.remove();
    }
  });

  it('observes the shadow root of an unrendered parent once it slots the host', async () => {
    const { host, connect, disconnect } = await makeHost();
    const shell = document.createElement('div');
    host.replaceWith(shell);
    const shellRoot = shell.attachShadow({ mode: 'open' });
    shell.append(host);
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      const wrapper = shellRoot.appendChild(document.createElement('div'));
      wrapper.append(document.createElement('slot'));
      await aTimeout(0);
      const before = calls;
      wrapper.setAttribute('data-theme', 'dark');
      await aTimeout(0);
      expect(calls - before, 'the slot ancestry inside the parent root is observed').to.equal(1);
    } finally {
      disconnect();
      shell.remove();
    }
  });

  it('notifies watchers when an ancestor lang attribute changes without adding lang to THEME_ATTRIBUTES', async () => {
    const { host, connect, disconnect } = await makeHost();
    const wrapper = document.createElement('div');
    host.replaceWith(wrapper);
    wrapper.append(host);
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      expect(THEME_ATTRIBUTES).to.not.include('lang');
      connect();
      await aTimeout(0);
      calls = 0;
      wrapper.setAttribute('lang', 'ja');
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      disconnect();
      wrapper.remove();
    }
  });

  it('subscribes to and tracks MediaList mutations inside @import stylesheets', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const view = iframe.contentWindow as Window & typeof globalThis;
    const doc = iframe.contentDocument!;
    const urls: string[] = [];
    const style = doc.createElement('style');
    const watched = await makeHost(doc);
    const originalMatchMedia = view.matchMedia;
    const listeners = new Map<string, Set<(event: MediaQueryListEvent) => void>>();
    view.matchMedia = ((query: string) => {
      const callbacks = listeners.get(query) ?? new Set<(event: MediaQueryListEvent) => void>();
      listeners.set(query, callbacks);
      return {
        media: query,
        matches: false,
        onchange: null,
        addEventListener(_type: string, listener: EventListenerOrEventListenerObject) {
          callbacks.add(listener as (event: MediaQueryListEvent) => void);
        },
        removeEventListener(_type: string, listener: EventListenerOrEventListenerObject) {
          callbacks.delete(listener as (event: MediaQueryListEvent) => void);
        },
        addListener() {},
        removeListener() {},
        dispatchEvent: () => true,
      } as MediaQueryList;
    }) as typeof matchMedia;
    let calls = 0;
    new ThemeWatcher(watched.host, () => { calls++; });
    try {
      const innerUrl = view.URL.createObjectURL(
        new view.Blob(['@media (min-width: 7654px) { div { --lr-import-media: 1; } }'], { type: 'text/css' }),
      );
      urls.push(innerUrl);
      const midUrl = view.URL.createObjectURL(
        new view.Blob([`@import url("${innerUrl}");`], { type: 'text/css' }),
      );
      urls.push(midUrl);
      style.textContent = `@import url("${midUrl}");`;
      doc.head.append(style);

      await waitUntil(() => {
        const first = style.sheet?.cssRules[0] as CSSImportRule | undefined;
        const second = first?.styleSheet?.cssRules[0] as CSSImportRule | undefined;
        return (second?.styleSheet?.cssRules.length ?? 0) > 0;
      }, 'nested @import stylesheets never loaded');

      const midSheet = (style.sheet!.cssRules[0] as CSSImportRule).styleSheet!;
      const innerSheet = (midSheet.cssRules[0] as CSSImportRule).styleSheet!;
      const innerMediaRule = innerSheet.cssRules[0] as CSSMediaRule;

      watched.connect();
      const nestedCallbacks = listeners.get('(min-width: 7654px)');
      expect(nestedCallbacks?.size, 'media query inside @import sheet must be subscribed').to.equal(1);

      nestedCallbacks?.forEach((listener) => listener({ matches: true } as MediaQueryListEvent));
      await aTimeout(0);
      expect(calls).to.equal(1);

      // Mutating a @media rule's MediaList inside an @import sheet must invalidate the root.
      innerMediaRule.media.mediaText = '(min-width: 8765px)';
      await aTimeout(0);
      expect(calls, 'MediaList mutation inside @import rule must notify').to.equal(2);
      expect(listeners.get('(min-width: 8765px)')?.size).to.equal(1);

      // Mutating the imported sheet's own MediaList must invalidate and subscribe to its new query.
      innerSheet.media.mediaText = '(min-width: 9876px)';
      await aTimeout(0);
      expect(calls, 'imported sheet MediaList mutation must notify').to.equal(3);
      expect(listeners.get('(min-width: 9876px)')?.size).to.equal(1);
    } finally {
      watched.disconnect();
      view.matchMedia = originalMatchMedia;
      style.remove();
      for (const url of urls) view.URL.revokeObjectURL(url);
      iframe.remove();
    }
  });

  it('guards cyclic and opaque @import stylesheets when scanning media queries and MediaLists', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const view = iframe.contentWindow as Window & typeof globalThis;
    const doc = iframe.contentDocument!;
    const sheet = new view.CSSStyleSheet();
    const opaqueImported = {
      media: { mediaText: '(min-width: 6543px)' },
      get cssRules() {
        throw new DOMException('Cross-origin CSS rules are unavailable', 'SecurityError');
      },
    };
    const fakeRules = [
      { media: { mediaText: '' }, styleSheet: sheet },
      { media: { mediaText: '' }, styleSheet: opaqueImported },
    ];
    Object.defineProperty(sheet, 'cssRules', { configurable: true, value: fakeRules });
    doc.adoptedStyleSheets = [sheet];
    const unrelated = new view.CSSStyleSheet();
    const originalMatchMedia = view.matchMedia;
    const requested: string[] = [];
    view.matchMedia = ((query: string) => {
      requested.push(query);
      return originalMatchMedia.call(view, query);
    }) as typeof matchMedia;
    const watched = await makeHost(doc);
    let calls = 0;
    new ThemeWatcher(watched.host, () => { calls++; });
    try {
      expect(() => watched.connect()).to.not.throw();
      expect(requested).to.include('(min-width: 6543px)');
      unrelated.media.appendMedium('print');
      await aTimeout(0);
      expect(calls).to.equal(0);
    } finally {
      watched.disconnect();
      view.matchMedia = originalMatchMedia;
      iframe.remove();
    }
  });

  it('checks shadow-root ancestry in syncRootObserver without scanning all bindings on every connect', async () => {
    const shell = document.body.appendChild(document.createElement('div'));
    const root = shell.attachShadow({ mode: 'open' });
    const makeShadowHost = () => {
      const el = root.appendChild(document.createElement('div'));
      const controllers: ReactiveController[] = [];
      const host = Object.assign(el, {
        addController(c: ReactiveController) { controllers.push(c); },
        removeController() {},
        requestUpdate() {},
        updateComplete: Promise.resolve(true),
      });
      new ThemeWatcher(host, () => {});
      return {
        connect: () => controllers.forEach((c) => c.hostConnected?.()),
        disconnect: () => controllers.forEach((c) => c.hostDisconnected?.()),
      };
    };
    const hosts = Array.from({ length: 60 }, () => makeShadowHost());
    const originalIter = Set.prototype[Symbol.iterator];
    let setSteps = 0;
    const countStepsFor = (fn: () => void): number => {
      setSteps = 0;
      Set.prototype[Symbol.iterator] = function <T>(this: Set<T>): SetIterator<T> {
        const iter = originalIter.call(this) as SetIterator<T>;
        const next = iter.next.bind(iter);
        iter.next = () => {
          setSteps += 1;
          return next();
        };
        return iter;
      };
      try {
        fn();
        return setSteps;
      } finally {
        Set.prototype[Symbol.iterator] = originalIter;
      }
    };
    try {
      for (let i = 0; i < 5; i++) hosts[i]!.connect();
      const stepsAt5 = countStepsFor(() => hosts[5]!.connect());
      for (let i = 6; i < 59; i++) hosts[i]!.connect();
      const stepsAt59 = countStepsFor(() => hosts[59]!.connect());
      expect(stepsAt59, 'connecting into a populated shadow root must stay O(1) in existing bindings').to.equal(stepsAt5);
    } finally {
      Set.prototype[Symbol.iterator] = originalIter;
      for (const h of hosts) h.disconnect();
      shell.remove();
    }
  });
});
