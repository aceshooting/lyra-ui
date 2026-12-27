import { expect } from '@open-wc/testing';
import {
  getLyraLocaleDirection,
  registerLyraLocale,
  resolveLyraStringWithLocale,
  setLyraLocale,
} from './localization-runtime.js';
import { cacheBounded } from './bounded-cache.js';
import {
  inheritedLocale,
  liveHostLocaleSubscriptions,
  resolveActiveOrExplicitLocale,
  resolveLyraLocaleWithHostOverride,
  resolveLyraServerLocale,
  snapshotLyraLocaleStrings,
} from './localization-runtime-core.js';

type LocaleRegistry = Parameters<typeof liveHostLocaleSubscriptions>[0];
type HostLocaleSubscription = LocaleRegistry['hostLocaleListeners'] extends Set<infer T> ? T : never;

describe('localization with missing or unusual data', () => {
  it('reads as left-to-right when the platform cannot describe a locale', () => {
    expect(getLyraLocaleDirection('ks-Arab')).to.equal('rtl');
    const original = Intl.Locale;
    Object.defineProperty(Intl, 'Locale', { configurable: true, writable: true, value: class { constructor() { throw new RangeError('unsupported'); } } });
    try {
      expect(getLyraLocaleDirection('ks-Arab')).to.equal('ltr');
    } finally {
      Object.defineProperty(Intl, 'Locale', { configurable: true, writable: true, value: original });
    }
  });

  it('answers an empty message for a key that is not a string', () => {
    expect(resolveLyraStringWithLocale(() => 'en', 7 as never)).to.equal('');
    expect(resolveLyraStringWithLocale(() => 'en', 'unknownKey')).to.equal('unknownKey');
  });

  it('keeps the chain bounded for a tag with the most subtags it accepts', () => {
    registerLyraLocale('qaa-latn-xx', { close: 'Sibling' });
    const long = `qaa-${Array.from({ length: 30 }, (_, index) => `v${String(index).padStart(4, '0')}`).join('-')}`;
    expect(resolveLyraStringWithLocale(() => long, 'close', undefined, undefined, undefined, { close: 'Close' })).to.equal('Sibling');
  });

  it('refreshes recency when cacheBounded overwrites an existing key', () => {
    const cache = new Map<string, number>();
    cacheBounded(cache, 'first', 1);
    cacheBounded(cache, 'second', 2);
    cacheBounded(cache, 'first', 3);
    expect([...cache.entries()]).to.deep.equal([
      ['second', 2],
      ['first', 3],
    ]);
  });

  it('resolves explicit, auto, server, host-override, and documentElement-less locales cleanly', () => {
    const previous = resolveActiveOrExplicitLocale(undefined) ?? '';
    try {
      setLyraLocale('');
      expect(resolveActiveOrExplicitLocale('fr-CA')).to.equal('fr-CA');
      expect(resolveActiveOrExplicitLocale('auto')).to.equal(undefined);
      expect(resolveActiveOrExplicitLocale('  ')).to.equal(undefined);
      expect(resolveActiveOrExplicitLocale(undefined)).to.equal(undefined);

      const xmlDoc = document.implementation.createDocument(null, null, null);
      const xmlEl = xmlDoc.createElement('probe');
      expect(inheritedLocale(xmlEl)).to.equal('en');

      const host = document.createElement('div');
      expect(resolveLyraServerLocale(host)).to.equal('en');
      host.setAttribute('lang', 'de_DE');
      expect(resolveLyraServerLocale(host)).to.equal('de-DE');
      host.setAttribute('locale', 'fr_CA');
      expect(resolveLyraServerLocale(host)).to.equal('fr-CA');
      host.removeAttribute('locale');
      host.removeAttribute('lang');

      expect(resolveLyraLocaleWithHostOverride(host, null as unknown as string)).to.equal('en');
      expect(resolveLyraLocaleWithHostOverride(host, 'es_ES')).to.equal('es-ES');

      setLyraLocale('de');
      expect(resolveActiveOrExplicitLocale('AUTO')).to.equal('de');
      expect(resolveActiveOrExplicitLocale(undefined)).to.equal('de');
      expect(resolveLyraServerLocale(host)).to.equal('de');
    } finally {
      setLyraLocale(previous);
    }
  });

  it('rejects a plural message whose enumerable key disappears before hasOwnProperty', () => {
    let descriptorReads = 0;
    const disappearingPlural = new Proxy(
      {},
      {
        ownKeys: () => ['other'],
        getOwnPropertyDescriptor: (_target, prop) => {
          if (prop !== 'other') return undefined;
          descriptorReads += 1;
          return descriptorReads === 1
            ? { configurable: true, enumerable: true, value: 'Items' }
            : undefined;
        },
      },
    );
    const snapshot = snapshotLyraLocaleStrings({ count: disappearingPlural });
    expect(snapshot['count']).to.equal(undefined);
    expect(descriptorReads).to.be.greaterThan(1);
  });

  it('prunes garbage-collected WeakRef host subscriptions during live snapshot collection', () => {
    let unregistered = 0;
    const deadSubscription = { deref: () => undefined } as unknown as HostLocaleSubscription;
    const hostLocaleListeners = new Set<HostLocaleSubscription>([deadSubscription]);
    const fakeRegistry = {
      hostLocaleListeners,
      hostLocaleFinalizer: {
        unregister(token: HostLocaleSubscription) {
          if (token === deadSubscription) unregistered += 1;
        },
      },
      ownerDocumentsWithBrowsingContext: new WeakSet<Document>(),
    } as unknown as LocaleRegistry;
    const live = liveHostLocaleSubscriptions(fakeRegistry);
    expect(live.length).to.equal(0);
    expect(hostLocaleListeners.size).to.equal(0);
    expect(unregistered).to.equal(1);
  });

  it('adopts an existing window registry, reuses its host context cache, and cleans up via hostLocaleFinalizer', async () => {
    const coreUrl = new URL('./localization-runtime-core.ts', import.meta.url).href;
    const runIframe = async <T>(code: string): Promise<T> => {
      const frame = document.createElement('iframe');
      document.body.append(frame);
      try {
        const doc = frame.contentDocument!;
        const view = frame.contentWindow!;
        const done = new Promise<T>((resolve, reject) => {
          view.addEventListener('message', (event) => resolve(event.data as T), { once: true });
          setTimeout(() => reject(new Error('localization iframe timed out')), 5000);
        });
        const script = doc.createElement('script');
        script.type = 'module';
        script.textContent = code;
        doc.head.append(script);
        return await done;
      } finally {
        frame.remove();
      }
    };

    // 1. peekHostContextCaches falls back to window[registryKey].hostContextCaches when hostContextCachesKey is absent.
    const peekCacheResult = await runIframe<{ locale: string | undefined }>(`
      const regKey = Symbol.for('@aceshooting/lyra-ui.locale-registry.v1');
      const caches = new WeakMap();
      const el = document.createElement('div');
      caches.set(el, { locale: 'ja' });
      window[regKey] = { hostContextCaches: caches };
      const core = await import(${JSON.stringify(coreUrl)});
      window.postMessage({ locale: core.peekLyraLocale(el) });
    `);
    expect(peekCacheResult).to.deep.equal({ locale: 'ja' });

    // 2. ensureHostContextCaches adopts window[registryKey].hostContextCaches and mirrors it onto hostContextCachesKey.
    const ensureCacheResult = await runIframe<{ adopted: boolean; mirrored: boolean }>(`
      const regKey = Symbol.for('@aceshooting/lyra-ui.locale-registry.v1');
      const cacheKey = Symbol.for('@aceshooting/lyra-ui.host-locale-cache.v1');
      const caches = new WeakMap();
      window[regKey] = { hostContextCaches: caches };
      const core = await import(${JSON.stringify(coreUrl)});
      const el = document.createElement('div');
      core.enableLyraLocaleCache(el);
      window.postMessage({ adopted: caches.has(el), mirrored: window[cacheKey] === caches });
    `);
    expect(ensureCacheResult).to.deep.equal({ adopted: true, mirrored: true });

    // 3. peekLocaleRegistry adopts an already-installed window[registryKey] and populates localHostContextCaches.
    const peekRegistryResult = await runIframe<{ active: string; cached: string | undefined }>(`
      const regKey = Symbol.for('@aceshooting/lyra-ui.locale-registry.v1');
      const caches = new WeakMap();
      const el = document.createElement('div');
      caches.set(el, { locale: 'pt-BR' });
      window[regKey] = { hostContextCaches: caches, activeLocale: 'pt-BR' };
      const core = await import(${JSON.stringify(coreUrl)});
      window.postMessage({ active: core.getLyraLocale(), cached: core.peekLyraLocale(el) });
    `);
    expect(peekRegistryResult).to.deep.equal({ active: 'pt-BR', cached: 'pt-BR' });

    // 4. hostLocaleFinalizer callback removes finalized subscriptions from hostLocaleListeners.
    const finalizerResult = await runIframe<{ before: number; after: number }>(`
      let capturedCallback;
      let capturedHeld;
      window.FinalizationRegistry = class {
        constructor(callback) { capturedCallback = callback; }
        register(_target, heldValue) { capturedHeld = heldValue; }
        unregister() {}
      };
      const core = await import(${JSON.stringify(coreUrl)});
      const el = document.createElement('div');
      el.requestUpdate = () => {};
      document.body.append(el);
      core.subscribeLyraLocaleForHost(el);
      const reg = core.ensureLocaleRegistry();
      const before = reg.hostLocaleListeners.size;
      capturedCallback(capturedHeld);
      window.postMessage({ before, after: reg.hostLocaleListeners.size });
    `);
    expect(finalizerResult).to.deep.equal({ before: 1, after: 0 });
  });
});
