import { expect, fixture, html, aTimeout, waitUntil } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { observeInheritedContext, recordInheritedLocaleRead } from './inherited-context-observer.js';
import { THEME_ATTRIBUTES } from './theme-observation.js';
import { invalidateLyraTheme, ThemeWatcher } from './theme-watcher.js';

const activeDisconnects = new Set<() => void>();

afterEach(() => {
  for (const disconnect of [...activeDisconnects]) disconnect();
  activeDisconnects.clear();
});

/** A minimal ReactiveControllerHost backed by a real element, capturing the controller the
 *  ThemeWatcher registers so tests can drive its lifecycle hooks directly. */
async function makeHost(ownerDocument: Document = document): Promise<{
  host: ReactiveControllerHost & HTMLElement;
  connect(): void;
  disconnect(): void;
}> {
  const el = ownerDocument === document
    ? ((await fixture(html`<div></div>`)) as HTMLElement)
    : ownerDocument.body.appendChild(ownerDocument.createElement('div'));
  const controllers: ReactiveController[] = [];
  const host = Object.assign(el, {
    addController(c: ReactiveController) {
      controllers.push(c);
    },
    removeController() {},
    requestUpdate() {},
    updateComplete: Promise.resolve(true),
  });
  let connected = false;
  const disconnect = () => {
    if (!connected) return;
    connected = false;
    controllers.forEach((c) => c.hostDisconnected?.());
    activeDisconnects.delete(disconnect);
  };
  return {
    host,
    connect: () => {
      if (connected) return;
      connected = true;
      activeDisconnects.add(disconnect);
      controllers.forEach((c) => c.hostConnected?.());
    },
    disconnect,
  };
}

// theme-watcher.ts publishes its per-realm hub under this well-known Symbol.for() key so that
// separately evaluated copies of the module (see the "separately evaluated ThemeWatcher modules"
// test) still share one instrumentation pass. That same registry key lets a test reach the hub
// from outside the module -- the only way to force `installed`/`patches` into states
// (already-installed, never-installed) that installRealmInstrumentation()/
// uninstallRealmInstrumentation() guard against but that ThemeWatcher's own call sites never
// organically produce (every real call site only invokes them while the hub is in the opposite
// state already).
const THEME_HUB_KEY = Symbol.for('@aceshooting/lyra-ui.theme-invalidation.v1');
interface TestableThemeHub {
  installed: boolean;
  patches: unknown[];
}
function hubForRealm(realm: Window): TestableThemeHub {
  return (realm as unknown as Record<symbol, unknown>)[THEME_HUB_KEY] as TestableThemeHub;
}

describe('ThemeWatcher', () => {
  for (const [attribute, value] of [
    ['data-lr-mode', 'dark'],
    ['data-lr-look', 'shadcn'],
    ['data-lr-surface', 'glass'],
    ['data-lr-density', 'compact'],
    ['data-lr-accent', 'ruby'],
    ['data-lr-theme-scope', ''],
    ['data-lr-chart-palette', 'vivid'],
    ['data-lr-shape', 'square'],
    ['data-lr-elevation', 'flat'],
    ['data-lr-typography', 'automatic'],
  ] as const) {
    it(`invalidates inherited theme measurements when ${attribute} changes`, async () => {
      const { host, connect, disconnect } = await makeHost();
      const scope = document.createElement('div');
      host.replaceWith(scope);
      scope.attachShadow({ mode: 'open' }).append(host);
      const style = document.createElement('style');
      style.textContent = `div { --test-theme-value: 0; } div[${attribute}] { --test-theme-value: 1; }`;
      scope.before(style);
      let observed = '';
      let calls = 0;
      new ThemeWatcher(host, () => {
        observed = getComputedStyle(host).getPropertyValue('--test-theme-value').trim();
        calls++;
      });
      connect();
      try {
        scope.setAttribute(attribute, value);
        await aTimeout(0);
        expect(observed).to.equal('1');
        expect(calls).to.equal(1);
        scope.removeAttribute(attribute);
        await aTimeout(0);
        expect(observed).to.equal('0');
        expect(calls).to.equal(2);
        disconnect();
        scope.setAttribute(attribute, value);
        await aTimeout(0);
        expect(calls).to.equal(2);
      } finally {
        disconnect();
        scope.remove();
        style.remove();
      }
    });
  }

  it('invokes onChange (coalesced) when a watched attribute mutates on the host', async () => {
    const { host, connect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    connect();
    host.setAttribute('data-theme', 'a');
    host.setAttribute('data-color-scheme', 'b');
    await aTimeout(0);
    expect(calls).to.equal(1);
  });

  it('invokes onChange when a watched attribute mutates on an ancestor', async () => {
    const parent = (await fixture(html`<div><span></span></div>`)) as HTMLElement;
    const child = parent.querySelector('span') as HTMLElement;
    const controllers: ReactiveController[] = [];
    const host = Object.assign(child, {
      addController(c: ReactiveController) {
        controllers.push(c);
      },
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    }) as unknown as ReactiveControllerHost & Element;
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    controllers.forEach((c) => c.hostConnected?.());
    try {
      parent.setAttribute('data-theme', 'dark');
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      controllers.forEach((c) => c.hostDisconnected?.());
    }
  });

  it('invokes onChange when data-lr-theme toggles on an ancestor', async () => {
    // data-lr-theme is the library's own light/dark switch: an ancestor carrying it re-resolves
    // every token in tokens.styles.ts and tokens/palette.styles.ts, with nothing else to observe.
    const parent = (await fixture(html`<div><span></span></div>`)) as HTMLElement;
    const child = parent.querySelector('span') as HTMLElement;
    const controllers: ReactiveController[] = [];
    const host = Object.assign(child, {
      addController(c: ReactiveController) {
        controllers.push(c);
      },
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    }) as unknown as ReactiveControllerHost & Element;
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    controllers.forEach((c) => c.hostConnected?.());
    try {
      parent.setAttribute('data-lr-theme', 'dark');
      await aTimeout(0);
      expect(calls).to.equal(1);
      parent.setAttribute('data-lr-theme', 'light');
      await aTimeout(0);
      expect(calls).to.equal(2);
    } finally {
      controllers.forEach((c) => c.hostDisconnected?.());
    }
  });

  it('invokes onChange when data-lr-theme mutates on the host itself', async () => {
    const { host, connect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    connect();
    host.setAttribute('data-lr-theme', 'dark');
    await aTimeout(0);
    expect(calls).to.equal(1);
  });

  it('stops observing after hostDisconnected()', async () => {
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    connect();
    disconnect();
    host.setAttribute('data-theme', 'a');
    await aTimeout(0);
    expect(calls).to.equal(0);
  });

  it('does nothing when the host document has no defaultView (defensive branch)', async () => {
    const { host, connect } = await makeHost();
    new ThemeWatcher(host, () => {});
    Object.defineProperty(host, 'ownerDocument', { configurable: true, value: { defaultView: null } });
    try {
      expect(() => connect()).to.not.throw();
    } finally {
      delete (host as unknown as Record<string, unknown>)['ownerDocument'];
    }
  });

  it('skips the MutationObserver when the global is unavailable (defensive branch)', async () => {
    const { host, connect } = await makeHost();
    const original = window.MutationObserver;
    // @ts-expect-error -- deliberately removing the global to exercise the fallback
    delete window.MutationObserver;
    try {
      new ThemeWatcher(host, () => {});
      expect(() => connect()).to.not.throw();
    } finally {
      window.MutationObserver = original;
    }
  });

  it('coalesces explicit public invalidations and is server-safe without a root', async () => {
    const { host, connect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    connect();
    invalidateLyraTheme(document);
    invalidateLyraTheme(host);
    await aTimeout(0);
    expect(calls).to.equal(1);
    expect(() => invalidateLyraTheme()).to.not.throw();
  });

  it('reacts to stylesheet text and rule-only changes', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    let calls = 0;
    const watched = await makeHost(frameDocument);
    new ThemeWatcher(watched.host, () => calls++);
    watched.connect();

    const style = frameDocument.createElement('style');
    style.textContent = ':root { --lr-theme-test: red; }';
    frameDocument.head.append(style);
    try {
      await aTimeout(0);
      calls = 0;
      style.textContent = ':root { --lr-theme-test: orange; }';
      await aTimeout(0);
      expect(calls).to.equal(1);

      style.sheet!.insertRule(':root { --lr-theme-test: blue; }');
      style.sheet!.deleteRule(0);
      await aTimeout(0);
      expect(calls).to.equal(2);
    } finally {
      style.remove();
      watched.disconnect();
    }
  });

  it('keeps stylesheet instrumentation isolated to its browser realm', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const top = await makeHost();
    const frame = await makeHost(frameDocument);
    let topCalls = 0;
    let frameCalls = 0;
    new ThemeWatcher(top.host, () => topCalls++);
    new ThemeWatcher(frame.host, () => frameCalls++);
    top.connect();
    frame.connect();
    const topStyle = document.createElement('style');
    const frameStyle = frameDocument.createElement('style');
    topStyle.textContent = ':root {}';
    frameStyle.textContent = ':root {}';
    document.head.append(topStyle);
    frameDocument.head.append(frameStyle);
    try {
      await aTimeout(0);
      topCalls = 0;
      frameCalls = 0;
      frameStyle.sheet!.insertRule(':root { --lr-theme-test: plum; }');
      await aTimeout(0);
      expect(frameCalls).to.equal(1);
      expect(topCalls).to.equal(0);

      topStyle.sheet!.insertRule(':root { --lr-theme-test: gold; }');
      await aTimeout(0);
      expect(topCalls).to.equal(1);
      expect(frameCalls).to.equal(1);
    } finally {
      topStyle.remove();
      frameStyle.remove();
      top.disconnect();
      frame.disconnect();
    }
  });

  it('reacts to nested grouping-rule, media-text, and link activation changes', async () => {
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    connect();
    const style = document.createElement('style');
    style.textContent = '@media all {}';
    const link = document.createElement('link');
    link.rel = 'preload';
    document.head.append(style, link);
    try {
      await aTimeout(0);
      calls = 0;
      const mediaRule = style.sheet!.cssRules[0] as CSSMediaRule;
      mediaRule.insertRule(':root { --lr-theme-test: teal; }');
      mediaRule.deleteRule(0);
      await aTimeout(0);
      expect(calls).to.equal(1);

      mediaRule.media.mediaText = '(min-width: 1px)';
      await aTimeout(0);
      expect(calls).to.equal(2);

      style.sheet!.media.mediaText = '(min-width: 1px)';
      await aTimeout(0);
      expect(calls).to.equal(3);

      link.rel = 'stylesheet';
      await aTimeout(0);
      expect(calls).to.equal(4);
    } finally {
      style.remove();
      link.remove();
      disconnect();
    }
  });

  it('continues past an opaque nested rule while locating a later relevant media list', async () => {
    const first = document.createElement('style');
    first.textContent = '@media all {}';
    const second = document.createElement('style');
    second.textContent = ':root {}';
    document.head.append(first, second);
    const mediaRule = first.sheet!.cssRules[0] as CSSMediaRule;
    const originalRules = Object.getOwnPropertyDescriptor(mediaRule, 'cssRules');
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      await aTimeout(0);
      calls = 0;
      Object.defineProperty(mediaRule, 'cssRules', {
        configurable: true,
        get() {
          throw new Error('opaque nested rules');
        },
      });
      second.sheet!.media.mediaText = '(min-width: 2px)';
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      if (originalRules) Object.defineProperty(mediaRule, 'cssRules', originalRules);
      else Reflect.deleteProperty(mediaRule, 'cssRules');
      first.remove();
      second.remove();
      disconnect();
    }
  });

  it('reacts to adopted stylesheet replacement and constructed-sheet mutation', async () => {
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    connect();
    const originalSheets = document.adoptedStyleSheets;
    const sheet = new CSSStyleSheet();
    try {
      document.adoptedStyleSheets = [...originalSheets, sheet];
      await aTimeout(0);
      expect(calls).to.equal(1);

      sheet.replaceSync(':root { --lr-theme-test: green; }');
      await aTimeout(0);
      expect(calls).to.equal(2);

      const returned = sheet.replace(':root { --lr-theme-test: purple; }');
      expect(returned).to.be.instanceOf(Promise);
      await returned;
      await aTimeout(0);
      expect(calls).to.equal(3);
    } finally {
      document.adoptedStyleSheets = originalSheets;
      disconnect();
    }
  });

  it('does not scan watched roots for an unrelated shadow-root stylesheet replacement', async () => {
    const { host, connect, disconnect } = await makeHost();
    const watchedRoot = host.attachShadow({ mode: 'open' });
    const unrelatedHost = document.body.appendChild(document.createElement('div'));
    const unrelatedRoot = unrelatedHost.attachShadow({ mode: 'open' });
    const watchedSheets = watchedRoot.adoptedStyleSheets;
    const unrelatedSheets = unrelatedRoot.adoptedStyleSheets;
    const originalQuerySelectorAll = watchedRoot.querySelectorAll.bind(watchedRoot);
    let watchedRootScans = 0;
    Object.defineProperty(watchedRoot, 'querySelectorAll', {
      configurable: true,
      value(selectors: string) {
        if (selectors === 'style, link') watchedRootScans += 1;
        return originalQuerySelectorAll(selectors);
      },
    });
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      const baselineScans = watchedRootScans;
      unrelatedRoot.adoptedStyleSheets = [new CSSStyleSheet()];
      await aTimeout(0);
      expect(calls).to.equal(0);
      expect(watchedRootScans).to.equal(baselineScans);

      watchedRoot.adoptedStyleSheets = [new CSSStyleSheet()];
      await aTimeout(0);
      expect(calls).to.equal(1);
      expect(watchedRootScans).to.be.greaterThan(baselineScans);
    } finally {
      disconnect();
      watchedRoot.adoptedStyleSheets = watchedSheets;
      unrelatedRoot.adoptedStyleSheets = unrelatedSheets;
      unrelatedHost.remove();
      delete (watchedRoot as unknown as Record<string, unknown>)
        ['querySelectorAll'];
    }
  });

  it('reacts when a constructed rule declaration changes without replacing its sheet', async () => {
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    connect();
    const originalSheets = document.adoptedStyleSheets;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(':root { --lr-theme-test: red; }');
    try {
      document.adoptedStyleSheets = [...originalSheets, sheet];
      await aTimeout(0);
      calls = 0;
      const declaration = (sheet.cssRules[0] as CSSStyleRule).style;
      declaration.setProperty('--lr-theme-test', 'blue');
      await aTimeout(0);
      expect(calls).to.equal(1);

      declaration.removeProperty('--lr-theme-test');
      await aTimeout(0);
      expect(calls).to.equal(2);
    } finally {
      document.adoptedStyleSheets = originalSheets;
      disconnect();
    }
  });

  it('ignores inline declaration writes outside the watched host ancestry', async () => {
    const { host, connect, disconnect } = await makeHost();
    const unrelated = document.body.appendChild(document.createElement('div'));
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      unrelated.style.setProperty('--lr-theme-test', 'unrelated');
      await aTimeout(0);
      expect(calls).to.equal(0);

      host.style.setProperty('--lr-theme-test', 'host');
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      unrelated.remove();
      disconnect();
    }
  });

  it('ignores an unadopted constructed stylesheet until it can affect the watched root', async () => {
    const { host, connect, disconnect } = await makeHost();
    const originalSheets = document.adoptedStyleSheets;
    const sheet = new CSSStyleSheet();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      sheet.replaceSync(':root { --lr-theme-test: red; }');
      await aTimeout(0);
      expect(calls).to.equal(0);

      document.adoptedStyleSheets = [...originalSheets, sheet];
      await aTimeout(0);
      expect(calls).to.equal(1);
      calls = 0;

      (sheet.cssRules[0] as CSSStyleRule).style.setProperty('--lr-theme-test', 'blue');
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      document.adoptedStyleSheets = originalSheets;
      disconnect();
    }
  });

  it('ignores CSSOM writes in a sibling shadow tree that cannot style the host', async () => {
    const { host, connect, disconnect } = await makeHost();
    const sibling = document.body.appendChild(document.createElement('div'));
    const siblingRoot = sibling.attachShadow({ mode: 'open' });
    const style = siblingRoot.appendChild(document.createElement('style'));
    style.textContent = ':host { --lr-theme-test: red; }';
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      (style.sheet!.cssRules[0] as CSSStyleRule).style.setProperty(
        '--lr-theme-test',
        'blue',
      );
      await aTimeout(0);
      expect(calls).to.equal(0);
    } finally {
      sibling.remove();
      disconnect();
    }
  });

  it('reacts to inline custom-property writes on the host assigned slot', async () => {
    const { host, connect, disconnect } = await makeHost();
    const shell = document.body.appendChild(document.createElement('div'));
    const root = shell.attachShadow({ mode: 'open' });
    const slot = root.appendChild(document.createElement('slot'));
    shell.append(host);
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      expect(host.assignedSlot === slot).to.equal(true);
      slot.style.setProperty('--lr-theme-test', 'slotted');
      await aTimeout(0);
      expect(calls).to.equal(1);
      expect(getComputedStyle(host).getPropertyValue('--lr-theme-test').trim()).to.equal('slotted');
    } finally {
      disconnect();
      shell.remove();
    }
  });

  it("reacts to CSSOM writes in the watched host's own :host stylesheet", async () => {
    const { host, connect, disconnect } = await makeHost();
    const root = host.attachShadow({ mode: 'open' });
    const style = root.appendChild(document.createElement('style'));
    style.textContent = ':host { --lr-theme-test: initial; }';
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      (style.sheet!.cssRules[0] as CSSStyleRule).style.setProperty(
        '--lr-theme-test',
        'updated',
      );
      await aTimeout(0);
      expect(calls).to.equal(1);
      expect(getComputedStyle(host).getPropertyValue('--lr-theme-test').trim()).to.equal('updated');
    } finally {
      disconnect();
    }
  });

  it('reacts to media-query-only theme changes and removes the listener on disconnect', async () => {
    const originalMatchMedia = window.matchMedia;
    const listeners = new Map<string, Set<(event: MediaQueryListEvent) => void>>();
    window.matchMedia = ((query: string) => {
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
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      const callbacks = listeners.get('(prefers-color-scheme: dark)');
      expect(callbacks?.size).to.equal(1);
      callbacks?.forEach((listener) => listener({ matches: true } as MediaQueryListEvent));
      await aTimeout(0);
      expect(calls).to.equal(1);
      disconnect();
      expect(callbacks?.size).to.equal(0);
    } finally {
      disconnect();
      window.matchMedia = originalMatchMedia;
    }
  });

  it('replaces a stylesheet media-query subscription without retaining the stale listener', async () => {
    const originalMatchMedia = window.matchMedia;
    const listeners = new Map<string, Set<(event: MediaQueryListEvent) => void>>();
    window.matchMedia = ((query: string) => {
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

    const { host, connect, disconnect } = await makeHost();
    const style = document.createElement('style');
    style.media = '(min-width: 640px)';
    style.textContent = ':root {}';
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      document.head.append(style);
      await aTimeout(0);

      const initialCallbacks = listeners.get('(min-width: 640px)');
      expect(initialCallbacks?.size).to.equal(1);
      calls = 0;
      initialCallbacks?.forEach((listener) => listener({ matches: true } as MediaQueryListEvent));
      await aTimeout(0);
      expect(calls).to.equal(1);

      style.media = '(min-width: 720px)';
      await aTimeout(0);
      expect(initialCallbacks?.size, 'the old MediaQueryList must be detached').to.equal(0);
      const replacementCallbacks = listeners.get('(min-width: 720px)');
      expect(replacementCallbacks?.size).to.equal(1);

      calls = 0;
      replacementCallbacks?.forEach((listener) => listener({ matches: true } as MediaQueryListEvent));
      await aTimeout(0);
      expect(calls).to.equal(1);

      disconnect();
      expect(replacementCallbacks?.size, 'the current MediaQueryList is also released').to.equal(0);
    } finally {
      style.remove();
      disconnect();
      window.matchMedia = originalMatchMedia;
    }
  });

  it('restores CSSOM descriptors after the last watcher disconnects', async () => {
    const descriptors = [
      [CSSStyleSheet.prototype, 'insertRule'],
      [CSSGroupingRule.prototype, 'insertRule'],
      [CSSStyleDeclaration.prototype, 'setProperty'],
      [MediaList.prototype, 'mediaText'],
      [Document.prototype, 'adoptedStyleSheets'],
    ] as const;
    const before = descriptors.map(([target, key]) =>
      Object.getOwnPropertyDescriptor(target, key));
    const { host, connect, disconnect } = await makeHost();
    new ThemeWatcher(host, () => {});
    connect();
    expect(Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'insertRule')?.value).to.not.equal(
      before[0]?.value,
    );
    disconnect();
    await aTimeout(0);
    descriptors.forEach(([target, key], index) => {
      expect(Object.getOwnPropertyDescriptor(target, key)).to.deep.equal(before[index]);
    });
  });

  it('keeps one realm patch active until every watcher disconnects', () => {
    const first = makeHost();
    const second = makeHost();
    return Promise.all([first, second]).then(([a, b]) => {
      const original = Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'insertRule')?.value;
      new ThemeWatcher(a.host, () => {});
      new ThemeWatcher(b.host, () => {});
      a.connect();
      const patched = Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'insertRule')?.value;
      b.connect();
      a.disconnect();
      expect(Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'insertRule')?.value).to.equal(patched);
      b.disconnect();
      expect(Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'insertRule')?.value).to.equal(original);
    });
  });

  it('preserves an async CSSStyleSheet method return value and a deferred rejection', async () => {
    const original = Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'replace')!;
    const expectedError = new Error('replace failed');
    let rejectReplace!: (reason: unknown) => void;
    const expectedPromise = new Promise<CSSStyleSheet>((_resolve, reject) => {
      rejectReplace = reject;
    });
    Object.defineProperty(CSSStyleSheet.prototype, 'replace', {
      ...original,
      value() {
        return expectedPromise;
      },
    });
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      const returned = new CSSStyleSheet().replace(':root {}');
      expect(returned).to.equal(expectedPromise);
      const rejection = returned.then(
        () => undefined,
        (error) => error,
      );
      rejectReplace(expectedError);
      expect(await rejection).to.equal(expectedError);
      await aTimeout(0);
      expect(calls).to.equal(0);
    } finally {
      disconnect();
      Object.defineProperty(CSSStyleSheet.prototype, 'replace', original);
    }
  });

  it('shares one realm patch across separately evaluated ThemeWatcher modules', async () => {
    const copyAPath = '../../dist/internal/theme-watcher.js?realm-copy=a';
    const copyBPath = '../../dist/internal/theme-watcher.js?realm-copy=b';
    const copyA = await import(copyAPath);
    const copyB = await import(copyBPath);
    const a = await makeHost();
    const b = await makeHost();
    const original = Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'insertRule')?.value;
    new copyA.ThemeWatcher(a.host, () => {});
    new copyB.ThemeWatcher(b.host, () => {});
    a.connect();
    const sharedPatch = Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'insertRule')?.value;
    b.connect();
    expect(Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'insertRule')?.value).to.equal(sharedPatch);
    a.disconnect();
    expect(Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'insertRule')?.value).to.equal(sharedPatch);
    b.disconnect();
    expect(Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'insertRule')?.value).to.equal(original);
  });

  it('invalidateLyraTheme no-ops for a root whose document has no defaultView', () => {
    // Documents minted via DOMImplementation (rather than by the browser navigating a browsing
    // context) are never associated with a window, so realmFor() resolves them to `undefined`.
    const detachedDocument = document.implementation.createHTMLDocument('detached');
    const detachedElement = detachedDocument.body.appendChild(detachedDocument.createElement('div'));
    expect(detachedDocument.defaultView).to.equal(null);
    expect(() => invalidateLyraTheme(detachedDocument)).to.not.throw();
    expect(() => invalidateLyraTheme(detachedElement)).to.not.throw();
  });

  it('does nothing when connecting a host owned by a defaultView-less document', () => {
    const detachedDocument = document.implementation.createHTMLDocument('detached');
    const detachedHost = detachedDocument.body.appendChild(detachedDocument.createElement('div'));
    const controllers: ReactiveController[] = [];
    const host = Object.assign(detachedHost, {
      addController(c: ReactiveController) {
        controllers.push(c);
      },
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    }) as unknown as ReactiveControllerHost & Element;
    new ThemeWatcher(host, () => {});
    expect(() => controllers.forEach((c) => c.hostConnected?.())).to.not.throw();
    expect(() => controllers.forEach((c) => c.hostDisconnected?.())).to.not.throw();
  });

  it('skips media-query refresh when matchMedia is unavailable (defensive branch)', async () => {
    const { host, connect, disconnect } = await makeHost();
    const original = window.matchMedia;
    // @ts-expect-error -- deliberately removing the global to exercise the fallback
    delete window.matchMedia;
    try {
      new ThemeWatcher(host, () => {});
      expect(() => connect()).to.not.throw();
    } finally {
      window.matchMedia = original;
      disconnect();
    }
  });

  it('is a no-op when installRealmInstrumentation runs against an already-installed hub', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow as Window;
    const watched = await makeHost(frameDocument);
    new ThemeWatcher(watched.host, () => {});
    watched.connect();
    const hub = hubForRealm(frameWindow);
    expect(hub.installed).to.be.true;
    expect(hub.patches.length).to.be.greaterThan(0);
    watched.disconnect();
    expect(hub.installed).to.be.false;
    expect(hub.patches.length).to.equal(0);

    // Force the hub back into "installed" with no subscribers -- the only way to reach
    // installRealmInstrumentation's own idempotency guard, since subscribeRealm() only ever calls
    // it while `installed` is false.
    hub.installed = true;
    try {
      expect(() => watched.connect()).to.not.throw();
      // The guard returned before touching hub.patches, so nothing got (re)installed.
      expect(hub.patches.length).to.equal(0);
    } finally {
      watched.disconnect();
    }
  });

  it('is a no-op when uninstallRealmInstrumentation runs against a hub that was never installed', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow as unknown as { CSSStyleSheet: { prototype: object } };
    const watched = await makeHost(frameDocument);
    new ThemeWatcher(watched.host, () => {});
    watched.connect();
    const hub = hubForRealm(frameWindow as unknown as Window);
    expect(hub.installed).to.be.true;
    expect(hub.patches.length).to.be.greaterThan(0);
    const patchedInsertRule = Object.getOwnPropertyDescriptor(
      frameWindow.CSSStyleSheet.prototype,
      'insertRule',
    )?.value;

    // Force the hub to report "not installed" while a real subscriber is still connected -- the
    // only way to reach uninstallRealmInstrumentation's own idempotency guard, since the sole
    // real call site only invokes it while `installed` is true.
    hub.installed = false;
    watched.disconnect();

    // The guard returned before reverting anything: the frame's CSSOM prototype is still patched
    // and the hub's bookkeeping is untouched (both would be reset by a real uninstall).
    expect(
      Object.getOwnPropertyDescriptor(frameWindow.CSSStyleSheet.prototype, 'insertRule')?.value,
    ).to.equal(patchedInsertRule);
    expect(hub.installed).to.be.false;
    expect(hub.patches.length).to.be.greaterThan(0);
  });

  it('is a no-op when the subscribeRealm unsubscribe closure runs twice', async () => {
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    const watcher = new ThemeWatcher(host, () => calls++);
    connect();
    const unsubscribeRealm = (watcher as unknown as { unsubscribeRealm?: () => void }).unsubscribeRealm;
    expect(unsubscribeRealm).to.be.a('function');
    expect(() => {
      unsubscribeRealm!();
      unsubscribeRealm!();
    }).to.not.throw();
    disconnect();
    host.setAttribute('data-theme', 'a');
    await aTimeout(0);
    expect(calls).to.equal(0);
  });

  it('skips a root without a documentElement when installing the MutationObserver', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow as Window & typeof globalThis;
    frameDocument.documentElement?.remove();
    expect(frameDocument.documentElement === null).to.equal(true);

    const detachedHost = frameDocument.createElement('div');
    const controllers: ReactiveController[] = [];
    const host = Object.assign(detachedHost, {
      addController(c: ReactiveController) {
        controllers.push(c);
      },
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    }) as unknown as ReactiveControllerHost & Element;

    let observeCalls = 0;
    const originalObserve = frameWindow.MutationObserver.prototype.observe;
    frameWindow.MutationObserver.prototype.observe = function (
      this: MutationObserver,
      target: Node,
      options?: MutationObserverInit,
    ): void {
      observeCalls += 1;
      originalObserve.call(this, target, options);
    };
    new ThemeWatcher(host, () => {});
    try {
      expect(() => controllers.forEach((c) => c.hostConnected?.())).to.not.throw();
      // The only root is the stripped document, whose `documentElement` is null -- installObserver
      // must `continue` past it rather than calling observe() with a null target.
      expect(observeCalls).to.equal(0);
    } finally {
      controllers.forEach((c) => c.hostDisconnected?.());
      frameWindow.MutationObserver.prototype.observe = originalObserve;
    }
  });

  it('does not throw when Document/ShadowRoot prototypes are absent or lack adoptedStyleSheets', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow as unknown as Record<string, unknown>;
    const originalShadowRoot = frameWindow['ShadowRoot'];
    const originalDocumentCtor = frameWindow['Document'];
    frameWindow['ShadowRoot'] = undefined; // patchAdoptedStyleSheets: `!prototype` guard
    frameWindow['Document'] = { prototype: Object.create(null) }; // patchAdoptedStyleSheets: `!target` guard
    const watched = await makeHost(frameDocument);
    new ThemeWatcher(watched.host, () => {});
    try {
      expect(() => watched.connect()).to.not.throw();
    } finally {
      watched.disconnect();
      frameWindow['ShadowRoot'] = originalShadowRoot;
      frameWindow['Document'] = originalDocumentCtor;
    }
  });

  it('does not throw when a style-related target property exists without a setter', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow as unknown as Record<string, unknown>;
    const originalDocumentCtor = frameWindow['Document'];
    const originalMediaList = frameWindow['MediaList'];
    const fakeDocumentProto: Record<string, unknown> = {};
    Object.defineProperty(fakeDocumentProto, 'adoptedStyleSheets', {
      value: [],
      writable: true,
      configurable: true,
    }); // data property, no setter -> patchAdoptedStyleSheets' `!original?.set` guard
    frameWindow['Document'] = { prototype: fakeDocumentProto };
    const fakeMediaListProto: Record<string, unknown> = {};
    Object.defineProperty(fakeMediaListProto, 'mediaText', {
      value: '',
      writable: true,
      configurable: true,
    }); // data property, no setter -> patchSetter's `!original?.set` guard
    frameWindow['MediaList'] = { prototype: fakeMediaListProto };
    const watched = await makeHost(frameDocument);
    new ThemeWatcher(watched.host, () => {});
    try {
      expect(() => watched.connect()).to.not.throw();
    } finally {
      watched.disconnect();
      frameWindow['Document'] = originalDocumentCtor;
      frameWindow['MediaList'] = originalMediaList;
    }
  });

  it('discovers a stylesheet nested inside a shadow root and registers its media query', async () => {
    const originalMatchMedia = window.matchMedia;
    const listeners = new Map<string, Set<(event: MediaQueryListEvent) => void>>();
    window.matchMedia = ((query: string) => {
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

    const shadowHost = document.createElement('div');
    document.body.append(shadowHost);
    const shadowRoot = shadowHost.attachShadow({ mode: 'open' });
    const hostEl = shadowRoot.appendChild(document.createElement('span'));
    const controllers: ReactiveController[] = [];
    const host = Object.assign(hostEl, {
      addController(c: ReactiveController) {
        controllers.push(c);
      },
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    }) as unknown as ReactiveControllerHost & Element;

    const style = document.createElement('style');
    style.media = '(min-width: 400px)';
    style.textContent = ':root {}';
    shadowRoot.appendChild(style);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    shadowRoot.appendChild(link);

    new ThemeWatcher(host, () => {});
    try {
      controllers.forEach((c) => c.hostConnected?.());
      // sheetsForRoot's ShadowRoot branch (querySelectorAll('style, link')) is the only way this
      // shadow-scoped <style>'s media query could have been discovered: shadow-root stylesheets
      // never appear in Document.styleSheets.
      expect(listeners.get('(min-width: 400px)')?.size).to.equal(1);
    } finally {
      controllers.forEach((c) => c.hostDisconnected?.());
      shadowHost.remove();
      window.matchMedia = originalMatchMedia;
    }
  });

  it('removes a stale media-query listener once a later refreshMediaQueries pass drops it', async () => {
    const originalMatchMedia = window.matchMedia;
    const listeners = new Map<string, Set<(event: MediaQueryListEvent) => void>>();
    window.matchMedia = ((query: string) => {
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

    const { host, connect, disconnect } = await makeHost();
    const style = document.createElement('style');
    style.media = '(min-width: 400px)';
    style.textContent = ':root {}';
    document.head.append(style);
    new ThemeWatcher(host, () => {});
    try {
      connect();
      await aTimeout(0);
      const staleCallbacks = listeners.get('(min-width: 400px)');
      expect(staleCallbacks?.size).to.equal(1);

      style.removeAttribute('media');
      await aTimeout(0);
      expect(staleCallbacks?.size).to.equal(0);
    } finally {
      style.remove();
      disconnect();
      window.matchMedia = originalMatchMedia;
    }
  });

  it('reacts to a load event dispatched at a stylesheet <link>', async () => {
    // A real network/data-URL load races the MutationObserver's own insertion-triggered call (both
    // fire within the same coalescing window), which would make a bare `calls` counter unable to
    // attribute the increment specifically to onStylesheetLoad rather than onMutations. Dispatching
    // a synthetic 'load' event once the insertion-triggered call has already settled isolates the
    // handler's own guard (`isStyleCarrier(target) && target.localName === 'link'`) deterministically.
    const { host, connect, disconnect } = await makeHost();
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    document.head.append(link);
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      await aTimeout(0);
      calls = 0;
      link.dispatchEvent(new Event('load'));
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      link.remove();
      disconnect();
    }
  });

  it('replaces a malformed pre-existing hub value at the shared registry key with a fresh valid hub', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow as Window;
    // A configurable, ordinarily-assigned value (unlike the frozen-null case below) at the
    // well-known key -- shaped nothing like a real hub, so hubFor()'s shape validation must
    // reject adopting it and overwrite it with a freshly created one instead.
    (frameWindow as unknown as Record<symbol, unknown>)[THEME_HUB_KEY] = { junk: true };
    const watched = await makeHost(frameDocument);
    let calls = 0;
    new ThemeWatcher(watched.host, () => calls++);
    try {
      watched.connect();
      const hub = hubForRealm(frameWindow);
      expect(hub.installed).to.be.true;
      expect(hub.patches.length).to.be.greaterThan(0);
      watched.host.setAttribute('data-theme', 'dark');
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      watched.disconnect();
      iframe.remove();
    }
  });

  it('conservatively invalidates for a mutation subject whose realm constructor is unavailable', async () => {
    const { host, connect, disconnect } = await makeHost();
    const unrelated = document.body.appendChild(document.createElement('div'));
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    connect();
    const realm = window as unknown as Record<string, unknown>;
    const originalDeclaration = realm['CSSStyleDeclaration'];
    // Without the realm's CSSStyleDeclaration constructor the write below cannot be classified
    // (or scoped to an ancestry), so the "unknown platform object" fallback must invalidate
    // rather than silently dropping it -- even though the element is outside the host's path.
    realm['CSSStyleDeclaration'] = undefined;
    try {
      unrelated.style.setProperty('--lr-theme-test', 'value');
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      realm['CSSStyleDeclaration'] = originalDeclaration;
      unrelated.remove();
      disconnect();
    }
  });

  it('drops a change queued before a disconnect/reconnect cycle instead of firing against a stale generation', async () => {
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    connect();
    // invalidateLyraTheme() synchronously calls queueChange(), which captures the *current*
    // generation and schedules a microtask before either disconnect() or the following connect()
    // below has a chance to run.
    invalidateLyraTheme(document);
    disconnect();
    connect();
    await aTimeout(0);
    // The microtask queued against the old generation must not fire onChange after the reconnect
    // bumped the generation twice (once on disconnect, once on connect).
    expect(calls).to.equal(0);
    disconnect();
  });

  it('keeps explicit invalidation working when a realm cannot store its shared hub', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow as Window;
    // An embedder may have made this shared registry slot immutable before Lyra loads. The
    // public invalidation API must still find the fallback hub created for that realm.
    Object.defineProperty(frameWindow, THEME_HUB_KEY, {
      configurable: false,
      enumerable: false,
      writable: false,
      value: null,
    });
    const watched = await makeHost(frameDocument);
    let calls = 0;
    new ThemeWatcher(watched.host, () => calls++);
    try {
      watched.connect();
      invalidateLyraTheme(frameDocument);
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      watched.disconnect();
      iframe.remove();
    }
  });

  it('keeps DOM theme observation available when a realm locks CSSOM descriptors', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow as Window & typeof globalThis;
    const locks = [
      [frameWindow.CSSStyleSheet.prototype, 'insertRule'],
      [frameWindow.CSSStyleDeclaration.prototype, 'setProperty'],
    ] as const;
    for (const [target, key] of locks) {
      const descriptor = Object.getOwnPropertyDescriptor(target, key)!;
      Object.defineProperty(target, key, { ...descriptor, configurable: false, writable: false });
    }
    const adoptedStyleSheets = Object.getOwnPropertyDescriptor(
      frameWindow.Document.prototype,
      'adoptedStyleSheets',
    );
    if (adoptedStyleSheets?.configurable) {
      Object.defineProperty(frameWindow.Document.prototype, 'adoptedStyleSheets', {
        ...adoptedStyleSheets,
        configurable: false,
      });
    }

    const watched = await makeHost(frameDocument);
    let calls = 0;
    new ThemeWatcher(watched.host, () => calls++);
    try {
      watched.connect();
      watched.host.setAttribute('data-theme', 'locked-realm');
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      watched.disconnect();
      // The locked descriptors belong only to this disposable iframe realm.
      iframe.remove();
    }
  });

  it('preserves a later CSSOM integration while its watcher disconnects', async () => {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const stylesheetPrototype = (
      iframe.contentWindow as Window & typeof globalThis
    ).CSSStyleSheet.prototype;
    const original = Object.getOwnPropertyDescriptor(stylesheetPrototype, 'insertRule')!;
    const watched = await makeHost(frameDocument);
    new ThemeWatcher(watched.host, () => {});
    const replacement = () => 0;
    try {
      watched.connect();
      const patched = Object.getOwnPropertyDescriptor(stylesheetPrototype, 'insertRule')!;
      Object.defineProperty(stylesheetPrototype, 'insertRule', { ...patched, value: replacement });
      watched.disconnect();
      expect(Object.getOwnPropertyDescriptor(stylesheetPrototype, 'insertRule')?.value).to.equal(replacement);
    } finally {
      watched.disconnect();
      Object.defineProperty(stylesheetPrototype, 'insertRule', original);
      iframe.remove();
    }
  });

  it('reacts to a browser media-query change event', async () => {
    const originalMatchMedia = window.matchMedia;
    const events = new Map<string, EventTarget>();
    window.matchMedia = ((query: string) => {
      const target = new EventTarget();
      events.set(query, target);
      return {
        media: query,
        matches: false,
        onchange: null,
        addEventListener: target.addEventListener.bind(target),
        removeEventListener: target.removeEventListener.bind(target),
        addListener() {},
        removeListener() {},
        dispatchEvent: target.dispatchEvent.bind(target),
      } as unknown as MediaQueryList;
    }) as typeof matchMedia;
    const { host, connect, disconnect } = await makeHost();
    let calls = 0;
    new ThemeWatcher(host, () => calls++);
    try {
      connect();
      events.get('(prefers-color-scheme: dark)')?.dispatchEvent(new Event('change'));
      await aTimeout(0);
      expect(calls).to.equal(1);

      disconnect();
      events.get('(prefers-color-scheme: dark)')?.dispatchEvent(new Event('change'));
      await aTimeout(0);
      expect(calls).to.equal(1);
    } finally {
      disconnect();
      window.matchMedia = originalMatchMedia;
    }
  });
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

describe('ThemeWatcher top-level stylesheet media', () => {
  async function mediaFrame() {
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const view = iframe.contentWindow as Window & typeof globalThis;
    const listeners = new Map<string, Set<() => void>>();
    view.matchMedia = ((query: string) => {
      const callbacks = listeners.get(query) ?? new Set<() => void>();
      listeners.set(query, callbacks);
      return {
        media: query,
        matches: false,
        addEventListener: (_type: string, listener: () => void) => { callbacks.add(listener); },
        removeEventListener: (_type: string, listener: () => void) => { callbacks.delete(listener); },
      } as unknown as MediaQueryList;
    }) as typeof matchMedia;
    /** Subscribed queries naming this width, so list serialization differences do not matter. */
    const subscribed = (width: number) =>
      [...listeners].filter(([query, callbacks]) => query.includes(`${width}px`) && callbacks.size > 0).map(([query]) => query);
    const change = (width: number) => {
      for (const query of subscribed(width)) for (const callback of listeners.get(query)!) callback();
    };
    return { view, doc: iframe.contentDocument!, subscribed, change };
  }

  for (const scope of ['document', 'shadow root'] as const) {
    it(`tracks the media of a constructed sheet adopted by a ${scope}`, async () => {
      const { view, doc, subscribed, change } = await mediaFrame();
      const { host, connect, disconnect } = await makeHost(doc);
      let root: Document | ShadowRoot = doc;
      if (scope === 'shadow root') {
        root = doc.body.appendChild(doc.createElement('div')).attachShadow({ mode: 'open' });
        root.append(host);
      }
      const sheet = new view.CSSStyleSheet({ media: '(min-width: 901px)' });
      root.adoptedStyleSheets = [sheet];
      let calls = 0;
      new ThemeWatcher(host, () => { calls += 1; });
      connect();
      try {
        expect(subscribed(901)).to.have.length(1);
        change(901);
        await aTimeout(0);
        expect(calls).to.equal(1);

        sheet.media.appendMedium('(min-width: 902px)');
        await aTimeout(0);
        expect(calls).to.equal(2);
        expect(subscribed(902), 'an appended medium is subscribed').to.have.length(1);
        expect(subscribed(901), 'the previous list is released').to.deep.equal(subscribed(902));

        sheet.media.mediaText = '(min-width: 903px)';
        await aTimeout(0);
        expect([901, 902, 903].map((width) => subscribed(width).length)).to.deep.equal([0, 0, 1]);
        root.adoptedStyleSheets = [];
        await aTimeout(0);
        expect(subscribed(903)).to.have.length(0);
      } finally {
        disconnect();
      }
    });
  }

  it('follows a style element\'s live media list over its media attribute', async () => {
    const { doc, subscribed, change } = await mediaFrame();
    const { host, connect, disconnect } = await makeHost(doc);
    const style = doc.createElement('style');
    style.media = '(min-width: 911px)';
    style.textContent = ':root { --lr-theme-test: 1; }';
    doc.head.append(style);
    let calls = 0;
    new ThemeWatcher(host, () => { calls += 1; });
    connect();
    try {
      expect(subscribed(911)).to.have.length(1);
      style.sheet!.media.mediaText = '(min-width: 912px)';
      await aTimeout(0);
      expect([911, 912].map((width) => subscribed(width).length)).to.deep.equal([0, 1]);
      calls = 0;
      change(912);
      await aTimeout(0);
      expect(calls).to.equal(1);

      style.sheet!.media.mediaText = '';
      await aTimeout(0);
      expect([911, 912].map((width) => subscribed(width).length), 'an emptied list applies unconditionally').to.deep.equal([0, 0]);

      style.media = '(min-width: 913px)';
      await aTimeout(0);
      expect(subscribed(913), 'a later attribute change applies again').to.have.length(1);
    } finally {
      disconnect();
    }
  });

  it('falls back to the media attribute when a sheet\'s media list cannot be read', async () => {
    const { doc, subscribed } = await mediaFrame();
    const { host, connect, disconnect } = await makeHost(doc);
    const [opaque, readable] = [921, 922].map((width) => {
      const style = doc.createElement('style');
      style.media = `(min-width: ${width}px)`;
      style.textContent = ':root {}';
      doc.head.append(style);
      return style;
    });
    const opaqueSheet = opaque!.sheet!;
    const { sheet } = readable!;
    Object.defineProperty(opaqueSheet, 'media', { configurable: true, get() { throw new DOMException('Opaque', 'SecurityError'); } });
    new ThemeWatcher(host, () => undefined);
    connect();
    try {
      expect([921, 922].map((width) => subscribed(width).length)).to.deep.equal([1, 1]);
      sheet!.media.mediaText = '(min-width: 923px)';
      await aTimeout(0);
      expect([921, 922, 923].map((width) => subscribed(width).length)).to.deep.equal([1, 0, 1]);
    } finally {
      disconnect();
    }
  });
});
