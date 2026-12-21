import { expect, fixture, html, aTimeout } from '@open-wc/testing';
import { ThemeWatcher } from './theme-watcher.js';
import { activeDisconnects, makeHost } from '../../test/theme-watcher-fixtures.js';

afterEach(() => {
  for (const disconnect of [...activeDisconnects]) disconnect();
  activeDisconnects.clear();
});

describe('ThemeWatcher', () => {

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
  });});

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
