import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-flag.js';
import './flag-peer.js';
import { loadFlagUrl, loadBulkFlagUrl, setFlagUrlResolver } from '../../lr-flag.js';
import { registerLyraFlagPeer } from './flag-peer.js';
import type { LyraFlag } from '../../lr-flag.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { TEST_FLAG_SRC, TEST_FLAG_SRC_REPLACEMENT, captureConsoleWarnings, reopenResolveFailureWarning, img } from '../../../../test/flag-fixtures.js';

beforeEach(() => rearmDevWarnings('lr-flag-peer'));

expectLocaleFallback('de', ['loading']);

expectLocaleFallback('fr', ['loading']);

// A peer that is INSTALLED but too old to carry the capability is a different failure from a peer
// that is not installed at all, and the two were reported identically: "install it with `pnpm add
// @aceshooting/lyra-flags`" — advice a reader has already followed. That matters more from this
// release on, because the bulk-standard entry point requires `createFlagUrlResolver` on the
// tier-committed subpath, which older peers do not export; a consumer who upgrades lyra-ui while
// pinning the peer lands here, and the generic message sends them to look for the wrong problem.
describe('peer capability diagnostics', () => {
  function captureWarnings(): { calls: unknown[][]; restore: () => void } {
    const calls: unknown[][] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => calls.push(args);
    return { calls, restore: () => { console.warn = originalWarn; } };
  }

  it('distinguishes an absent peer from one that loaded without the bulk capability', async () => {
    const absent = captureWarnings();
    try {
      await loadBulkFlagUrl(() => Promise.reject(new Error("Cannot find module '@aceshooting/lyra-flags'")));
    } finally {
      absent.restore();
    }
    const outdated = captureWarnings();
    try {
      await loadBulkFlagUrl(() => Promise.resolve({ flagUrl: () => '/x.svg' }));
    } finally {
      outdated.restore();
    }

    expect(absent.calls.length).to.equal(1);
    expect(outdated.calls.length).to.equal(1);
    const absentText = String(absent.calls[0]![0]);
    const outdatedText = String(outdated.calls[0]![0]);
    expect(absentText, 'an absent peer is still told to install it').to.contain('install');
    expect(
      outdatedText,
      'an installed-but-incapable peer must not be told to install what it already has',
    ).to.not.contain('install it with');
    expect(outdatedText).to.contain('createFlagUrlResolver');
    expect(outdatedText, 'and must say the package is present').to.contain('installed');
  });

  it('makes the same distinction for the per-code resolver', async () => {
    const outdated = captureWarnings();
    try {
      await loadFlagUrl(() => Promise.resolve({ somethingElse: 1 }));
    } finally {
      outdated.restore();
    }
    expect(outdated.calls.length).to.equal(1);
    expect(String(outdated.calls[0]![0])).to.contain('flagUrl');
    expect(String(outdated.calls[0]![0])).to.not.contain('install it with');
  });
});

describe('transient peer import failure', () => {
  const FAILED_FETCH = 'Failed to fetch dynamically imported module: /node_modules/@aceshooting/lyra-flags/index.js';
  for (const [name, load, peer] of [
    ['per-code', loadFlagUrl, { flagUrl: async (code: string) => `/flags/${code}.svg` }],
    ['bulk', loadBulkFlagUrl, { createFlagUrlResolver: () => async (code: string) => `/flags/${code}.svg` }],
  ] as const) {
    it(`retries a ${name} import that rejected and keeps the first success`, async () => {
      const calls: unknown[][] = [];
      const originalWarn = console.warn;
      console.warn = (...args: unknown[]) => calls.push(args);
      let attempts = 0;
      let available = false;
      try {
        const resolve = await load(async () => {
          attempts++;
          if (!available) throw new TypeError(FAILED_FETCH);
          return peer;
        });
        expect(typeof resolve).to.equal('function');
        expect(calls.length).to.equal(1);
        expect(String(calls[0]![0])).to.contain('could not load');
        expect(String(calls[0]![0])).to.not.contain('install it with');
        let rejected = false;
        try { await resolve!('fr'); } catch { rejected = true; }
        expect(rejected, 'a still-failing import fails the resolution closed').to.be.true;
        available = true;
        expect(await resolve!('fr')).to.equal('/flags/fr.svg');
        expect(await resolve!('de')).to.equal('/flags/de.svg');
        expect(attempts).to.equal(3);
        expect(calls.length).to.equal(1);
      } finally {
        console.warn = originalWarn;
      }
    });
  }

  it('fails closed when the retried import lacks the capability', async () => {
    const calls: unknown[][] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => calls.push(args);
    let first = true;
    try {
      const resolve = await loadFlagUrl(async () => {
        if (first) { first = false; throw new TypeError(FAILED_FETCH); }
        return { somethingElse: 1 };
      });
      let rejected = false;
      try { await resolve!('fr'); } catch { rejected = true; }
      expect(rejected).to.be.true;
      expect(calls.length).to.equal(2);
      expect(String(calls[1]![0])).to.contain('version mismatch');
    } finally {
      console.warn = originalWarn;
    }
  });

  it('shows the error part and then the flag once a failed peer import recovers', async () => {
    let available = false;
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      setFlagUrlResolver(loadFlagUrl(async () => {
        if (!available) throw new TypeError(FAILED_FETCH);
        return { flagUrl: async () => TEST_FLAG_SRC };
      }));
      const el = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
      await waitUntil(() => el.shadowRoot?.querySelector('[part="error"]') !== null);
      available = true;
      el.country = 'de';
      await waitUntil(() => el.shadowRoot?.querySelector('img') !== null);
      expect(el.shadowRoot?.querySelector('[part="error"]') === null).to.be.true;
    } finally {
      console.warn = originalWarn;
      setFlagUrlResolver(registerLyraFlagPeer());
    }
  });
});

describe('resolver output admission', () => {
  afterEach(() => setFlagUrlResolver(registerLyraFlagPeer()));

  it('fails visibly when the resolver returns an unsafe URL and recovers with a safe one', async () => {
    setFlagUrlResolver(async () => 'javascript:alert(1)');
    const el = await fixture<LyraFlag>(html`<lr-flag country="de"></lr-flag>`);
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part="error"]'), 'unsafe resolver URL fails closed');
    expect(el.shadowRoot!.querySelector('img') === null).to.equal(true);
    expect(el.hasAttribute('data-error')).to.equal(true);
    expect(el.getAttribute('aria-busy')).to.equal('false');

    setFlagUrlResolver(async () => TEST_FLAG_SRC);
    el.country = 'it';
    const image = await img(el);
    expect(image.getAttribute('src')).to.equal(TEST_FLAG_SRC);
    expect(el.hasAttribute('data-error')).to.equal(false);
  });
});

describe('synchronously throwing resolver', () => {
  afterEach(() => setFlagUrlResolver(registerLyraFlagPeer()));

  it('contains a resolver that throws before returning a promise', async () => {
    setFlagUrlResolver(((): never => { throw new Error('Resolver table unavailable'); }) as unknown as Parameters<typeof setFlagUrlResolver>[0]);
    reopenResolveFailureWarning();
    const { result: el, warnings } = await captureConsoleWarnings(async () => {
      const mounted = await fixture<LyraFlag>(html`<lr-flag country="nl"></lr-flag>`);
      await waitUntil(() => !!mounted.shadowRoot!.querySelector('[part="error"]'), 'synchronous throw fails closed');
      return mounted;
    });
    expect(warnings.join('\n')).to.include('failed to resolve a flag URL for "nl"');
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(el.shadowRoot!.querySelector('img') === null).to.equal(true);
  });
});

describe('image frame ring overlay', () => {
  afterEach(() => setFlagUrlResolver(registerLyraFlagPeer()));

  it('paints the ring as an overlay above the image, never on the replaced image', async () => {
    setFlagUrlResolver(async () => TEST_FLAG_SRC);
    const el = (await fixture(html`<lr-flag country="fr"></lr-flag>`)) as LyraFlag;
    const image = await img(el);
    const ring = el.shadowRoot!.querySelector('.ring') as HTMLElement;
    expect(getComputedStyle(image).boxShadow).to.equal('none');
    expect(getComputedStyle(ring).position).to.equal('absolute');
    expect(image.compareDocumentPosition(ring) & Node.DOCUMENT_POSITION_FOLLOWING).to.not.equal(0);
    const a = image.getBoundingClientRect();
    const b = ring.getBoundingClientRect();
    expect(Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1).to.equal(true);
  });

  it('sizes the loading skeleton like the circular flag it stands in for', async () => {
    setFlagUrlResolver(() => new Promise(() => undefined));
    const el = (await fixture(html`<lr-flag country="fr" shape="circle"></lr-flag>`)) as LyraFlag;
    await waitUntil(() => el.shadowRoot!.querySelector('.skeleton') !== null, 'no skeleton');
    const skeleton = el.shadowRoot!.querySelector<HTMLElement>('.skeleton')!;
    expect(skeleton.getAttribute('data-shape')).to.equal('circle');
    expect(skeleton.style.borderRadius).to.equal('50%');
    expect(el.shadowRoot!.querySelector('lr-skeleton') === null).to.equal(true);
  });
});

describe('compact bulk flag registration', () => {
  afterEach(() => setFlagUrlResolver(registerLyraFlagPeer()));

  it('renders compact artwork and falls back to the standard vector for a plain flag', async () => {
    const { registerLyraFlagCompactBulkPeer } = await import('./flag-peer-bulk-compact.js');
    setFlagUrlResolver(registerLyraFlagCompactBulkPeer());
    const el = await fixture<LyraFlag>(html`<lr-flag country="es" fidelity="compact"></lr-flag>`);
    const { flagUrl } = await import('@aceshooting/lyra-flags/compact');
    expect((await img(el)).getAttribute('src')).to.equal(await flagUrl('es'));
    el.country = 'fr';
    await waitUntil(() => el.shadowRoot?.querySelector('img')?.getAttribute('src')?.endsWith('/fr.svg') === true);
    expect((await img(el)).getAttribute('src')).to.equal(await flagUrl('fr'));
  });
});

describe('settled sources, forced colors and reflected vocabularies', () => {
  const SIZED_FLAG_SRC = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="4" height="3"%3E%3C/svg%3E';

  it('settles a server-rendered image that finished loading before hydration attached its listeners', async () => {
    const container = await fixture<HTMLElement>(html`<div><img id="warm" src=${SIZED_FLAG_SRC} alt="" /></div>`);
    const warm = container.querySelector<HTMLImageElement>('#warm')!;
    await waitUntil(() => warm.complete, 'the warm-up image never loaded');
    const el = document.createElement('lr-flag');
    el.label = 'Flag';
    el.src = SIZED_FLAG_SRC;
    // A shadow root present at first connect is what a declarative server render leaves behind.
    const root = el.attachShadow({ mode: 'open' });
    let swallowing = true;
    root.addEventListener('load', (event) => { if (swallowing) event.stopImmediatePropagation(); }, { capture: true });
    container.append(el);
    await el.updateComplete;
    // wait-reason: lets the post-hydration first-render seed run before load events flow again
    await aTimeout(0);
    swallowing = false;
    await waitUntil(() => !el.loading, 'the already-complete image never settled');
    expect(el.shadowRoot!.querySelector('[part="image"]')!.hasAttribute('hidden')).to.equal(false);
  });

  it('keeps the image ring and the error text visible in forced colors', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-flag id="loaded" src=${SIZED_FLAG_SRC} label="Flag"></lr-flag>
      <lr-flag id="failed" src="javascript:alert(1)"></lr-flag>
      <span id="probe" style="color: CanvasText"></span>
    </div>`);
    const loaded = wrapper.querySelector<LyraFlag>('#loaded')!;
    const failed = wrapper.querySelector<LyraFlag>('#failed')!;
    await waitUntil(() => !loaded.loading, 'the flag never loaded');
    await setForcedColors('active');
    try {
      const canvasText = getComputedStyle(wrapper.querySelector('#probe')!).color;
      const ring = getComputedStyle(loaded.shadowRoot!.querySelector('.ring')!);
      expect([ring.borderTopStyle, ring.borderTopColor]).to.deep.equal(['solid', canvasText]);
      expect(getComputedStyle(failed.shadowRoot!.querySelector('[part="error"]')!).color).to.equal(canvasText);
    } finally {
      await setForcedColors('none');
    }
  });

  it('repairs an invalid shape or fidelity attribute written over the reflected default', async () => {
    const el = await fixture<LyraFlag>(html`<lr-flag src=${SIZED_FLAG_SRC} label="Flag"></lr-flag>`);
    el.setAttribute('shape', 'bogus');
    el.setAttribute('fidelity', 'bogus');
    await el.updateComplete;
    expect([el.shape, el.getAttribute('shape'), el.fidelity, el.getAttribute('fidelity')])
      .to.deep.equal(['rect', 'rect', 'standard', 'standard']);
  });

  it('treats a whitespace-only src as absent when the code cannot resolve', async () => {
    const el = await fixture<LyraFlag>(html`<lr-flag src="   " country="SUN" fallback=${SIZED_FLAG_SRC}></lr-flag>`);
    await el.updateComplete;
    expect(el.hasAttribute('data-unresolved')).to.equal(true);
    const image = el.shadowRoot!.querySelector<HTMLImageElement>('[part="fallback-image"]');
    expect(image === null).to.equal(false);
    expect([image!.getAttribute('loading'), image!.getAttribute('decoding')]).to.deep.equal(['lazy', 'async']);
  });

  it('fails closed when a resolver rejects with a value that cannot be stringified', async () => {
    setFlagUrlResolver(async () => { throw Symbol('unprintable'); });
    let caught: unknown;
    const onUnhandled = (event: PromiseRejectionEvent): void => { caught = event.reason; };
    window.addEventListener('unhandledrejection', onUnhandled);
    reopenResolveFailureWarning();
    try {
      const { result: el } = await captureConsoleWarnings(async () => {
        const flag = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
        await waitUntil(() => flag.hasAttribute('data-error'), 'the rejected resolution never failed closed');
        return flag;
      });
      expect(el.loading).to.equal(false);
      expect(caught === undefined).to.equal(true);
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
      setFlagUrlResolver(registerLyraFlagPeer());
    }
  });
});

describe('resolver generation races', () => {
  afterEach(() => setFlagUrlResolver(registerLyraFlagPeer()));

  it('never caches an outgoing resolver result under the incoming generation', async () => {
    let settle!: (resolver: (code: string) => Promise<string>) => void;
    setFlagUrlResolver(new Promise((resolve) => { settle = resolve; }));
    const el = await fixture<LyraFlag>(html`<lr-flag country="pt"></lr-flag>`);
    await el.updateComplete;
    // The outgoing resolver settles in the same task that installs its replacement.
    // The outgoing resolver's own request is still pending when the incoming generation asks.
    // wait-reason: a slow resolver; its answer has to arrive after the replacement is installed.
    settle(() => new Promise<string>((resolve) => { setTimeout(() => resolve(TEST_FLAG_SRC), 100); }));
    setFlagUrlResolver(async () => TEST_FLAG_SRC_REPLACEMENT);
    expect((await img(el)).getAttribute('src')).to.equal(TEST_FLAG_SRC_REPLACEMENT);
  });

  it('does not reuse the pending answer of the same resolver from before it was installed again', async () => {
    const answers: ((url: string) => void)[] = [];
    const resolver = (): Promise<string> => new Promise((resolve) => { answers.push(resolve); });
    setFlagUrlResolver(resolver);
    const el = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
    await waitUntil(() => answers.length === 1);
    setFlagUrlResolver(null);
    setFlagUrlResolver(resolver);
    await waitUntil(() => answers.length === 2, 'the new registration asks again');
    answers[0]!(TEST_FLAG_SRC);
    answers[1]!(TEST_FLAG_SRC_REPLACEMENT);
    expect((await img(el)).getAttribute('src')).to.equal(TEST_FLAG_SRC_REPLACEMENT);
  });

  it('does not report a missing resolver for a generation that has already been replaced', async () => {
    let settle!: (resolver: null) => void;
    setFlagUrlResolver(new Promise((resolve) => { settle = resolve; }));
    const { result: el, warnings } = await captureConsoleWarnings(async () => {
      const mounted = await fixture<LyraFlag>(html`<lr-flag country="ie"></lr-flag>`);
      await mounted.updateComplete;
      settle(null);
      setFlagUrlResolver(async () => TEST_FLAG_SRC);
      await img(mounted);
      return mounted;
    });
    expect(warnings).to.deep.equal([]);
    expect(el.hasAttribute('data-error')).to.equal(false);
  });
});

describe('same-task moves and hostile codes', () => {
  afterEach(() => setFlagUrlResolver(registerLyraFlagPeer()));

  it('still announces a failure into a lazily mounted assertive sink after a same-task move', async () => {
    const selector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`;
    let rejectLoad!: (reason: Error) => void;
    setFlagUrlResolver(() => new Promise<string>((_resolve, reject) => { rejectLoad = reject; }));
    const wrapper = await fixture<HTMLDivElement>(html`<div><section></section><lr-flag country="be"></lr-flag></div>`);
    const el = wrapper.querySelector('lr-flag') as LyraFlag;
    await el.updateComplete;
    expect(document.querySelector(selector) === null, 'pending flag does not mount an assertive sink early').to.equal(true);
    wrapper.querySelector('section')!.append(el);
    await el.updateComplete;
    rejectLoad(new Error('network error'));
    await waitUntil(() => document.querySelector(selector) !== null, 'the sink mounts on failure after move');
    expect(document.querySelector(selector)!.textContent, 'the region is there before its text').to.equal('');
    await waitUntil(() => document.querySelector(selector)!.textContent!.includes('Flag unavailable'), 'announced');
    el.remove();
  });

  it('treats a non-string country as absent instead of throwing', async () => {
    const el = await fixture<LyraFlag>(html`<lr-flag></lr-flag>`);
    el.country = ['fr'] as never;
    await el.updateComplete;
    el.country = ['fra'] as never;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(el.loading).to.equal(false);
  });

  it('handles already-loaded, zero-dimension decoded, broken, stale, and detached unresolved flag edges', async () => {
    const sizedSrc = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="4" height="3"%3E%3C/svg%3E';
    const brokenSrc = 'data:image/png;base64,AA==';
    const container = await fixture<HTMLDivElement>(html`<div></div>`);

    // Load event settles before seedFirstRenderState runs settleCompletedImage(); decode() must not be called.
    const alreadySettled = document.createElement('lr-flag') as LyraFlag;
    alreadySettled.label = 'Flag';
    alreadySettled.src = sizedSrc;
    const settledRoot = alreadySettled.attachShadow({ mode: 'open' });
    let settledDecodeCalls = 0;
    const settledObserver = new MutationObserver(() => {
      const target = settledRoot.querySelector<HTMLImageElement>('[part="image"]');
      if (!target) return;
      settledObserver.disconnect();
      Object.defineProperty(target, 'complete', { configurable: true, get: () => true });
      Object.defineProperty(target, 'naturalWidth', { configurable: true, get: () => 0 });
      Object.defineProperty(target, 'naturalHeight', { configurable: true, get: () => 0 });
      target.decode = () => {
        settledDecodeCalls += 1;
        return Promise.reject(new Error('unexpected decode on settled flag'));
      };
      target.dispatchEvent(new Event('load'));
    });
    settledObserver.observe(settledRoot, { childList: true, subtree: true });
    container.append(alreadySettled);
    await alreadySettled.updateComplete;
    await waitUntil(() => !alreadySettled.loading);
    // wait-reason: lets the post-hydration seedFirstRenderState run after @load already settled
    await aTimeout(0);
    expect([settledDecodeCalls, alreadySettled.hasAttribute('data-error')]).to.deep.equal([0, false]);

    // Pre-completed image with positive natural dimensions settles directly without load or decode().
    const warmed = document.createElement('lr-flag') as LyraFlag;
    warmed.label = 'Flag';
    warmed.src = sizedSrc;
    const warmedRoot = warmed.attachShadow({ mode: 'open' });
    warmedRoot.addEventListener('load', (event) => { event.stopImmediatePropagation(); }, { capture: true });
    let warmedDecodeCalls = 0;
    const warmedObserver = new MutationObserver(() => {
      const target = warmedRoot.querySelector<HTMLImageElement>('[part="image"]');
      if (!target) return;
      warmedObserver.disconnect();
      Object.defineProperty(target, 'complete', { configurable: true, get: () => true });
      Object.defineProperty(target, 'naturalWidth', { configurable: true, get: () => 4 });
      Object.defineProperty(target, 'naturalHeight', { configurable: true, get: () => 3 });
      target.decode = () => {
        warmedDecodeCalls += 1;
        return Promise.reject(new Error('unexpected decode on sized complete image'));
      };
    });
    warmedObserver.observe(warmedRoot, { childList: true, subtree: true });
    container.append(warmed);
    await warmed.updateComplete;
    await waitUntil(() => !warmed.loading, 'sized complete image never settled via settleCompletedImage');
    expect([warmedDecodeCalls, warmed.hasAttribute('data-error'), warmedRoot.querySelector('[part="image"]')!.hasAttribute('hidden')])
      .to.deep.equal([0, false, false]);

    // Complete image with zero natural size resolves via decode().
    const zeroSized = document.createElement('lr-flag') as LyraFlag;
    zeroSized.label = 'Flag';
    zeroSized.src = sizedSrc;
    const zeroRoot = zeroSized.attachShadow({ mode: 'open' });
    zeroRoot.addEventListener('load', (event) => { event.stopImmediatePropagation(); }, { capture: true });
    let decodeStarted = false;
    let resolveDecode!: () => void;
    const decodeDeferred = new Promise<void>((resolve) => { resolveDecode = resolve; });
    const zeroObserver = new MutationObserver(() => {
      const target = zeroRoot.querySelector<HTMLImageElement>('[part="image"]');
      if (!target) return;
      zeroObserver.disconnect();
      Object.defineProperty(target, 'complete', { configurable: true, get: () => true });
      Object.defineProperty(target, 'naturalWidth', { configurable: true, get: () => 0 });
      Object.defineProperty(target, 'naturalHeight', { configurable: true, get: () => 0 });
      target.decode = () => {
        decodeStarted = true;
        return decodeDeferred;
      };
    });
    zeroObserver.observe(zeroRoot, { childList: true, subtree: true });
    container.append(zeroSized);
    await zeroSized.updateComplete;
    await waitUntil(() => decodeStarted, 'zero-dimension image never entered decode()');
    expect(zeroSized.loading).to.equal(true);
    expect(zeroRoot.querySelector('[part="image"]')!.hasAttribute('hidden')).to.equal(true);
    resolveDecode();
    await waitUntil(() => !zeroSized.loading);
    expect(zeroRoot.querySelector('[part="image"]')!.hasAttribute('hidden')).to.equal(false);
    expect(zeroSized.hasAttribute('data-error')).to.equal(false);

    // Complete broken image with zero natural size fails via decode() rejection.
    const broken = document.createElement('lr-flag') as LyraFlag;
    broken.label = 'Flag';
    broken.src = brokenSrc;
    const brokenRoot = broken.attachShadow({ mode: 'open' });
    brokenRoot.addEventListener('error', (event) => { event.stopImmediatePropagation(); }, { capture: true });
    let brokenDecodeStarted = false;
    const brokenObserver = new MutationObserver(() => {
      const target = brokenRoot.querySelector<HTMLImageElement>('[part="image"]');
      if (!target) return;
      brokenObserver.disconnect();
      Object.defineProperty(target, 'complete', { configurable: true, get: () => true });
      Object.defineProperty(target, 'naturalWidth', { configurable: true, get: () => 0 });
      Object.defineProperty(target, 'naturalHeight', { configurable: true, get: () => 0 });
      target.decode = () => {
        brokenDecodeStarted = true;
        return Promise.reject(new DOMException('Decode failed', 'EncodingError'));
      };
    });
    brokenObserver.observe(brokenRoot, { childList: true, subtree: true });
    container.append(broken);
    await broken.updateComplete;
    await waitUntil(() => brokenDecodeStarted && broken.hasAttribute('data-error'));
    expect(broken.loading).to.equal(false);

    // Source replaced before obsolete decode() resolves keeps loading true and image hidden until the replacement loads.
    const stale = document.createElement('lr-flag') as LyraFlag;
    stale.label = 'Flag';
    stale.src = sizedSrc;
    const staleRoot = stale.attachShadow({ mode: 'open' });
    let swallowStaleLoad = true;
    staleRoot.addEventListener('load', (event) => { if (swallowStaleLoad) event.stopImmediatePropagation(); }, { capture: true });
    let staleDecodeStarted = false;
    let resolveStale!: () => void;
    const staleDeferred = new Promise<void>((resolve) => { resolveStale = resolve; });
    const staleObserver = new MutationObserver(() => {
      const target = staleRoot.querySelector<HTMLImageElement>('[part="image"]');
      if (!target) return;
      staleObserver.disconnect();
      Object.defineProperty(target, 'complete', { configurable: true, get: () => true });
      Object.defineProperty(target, 'naturalWidth', { configurable: true, get: () => 0 });
      Object.defineProperty(target, 'naturalHeight', { configurable: true, get: () => 0 });
      target.decode = () => {
        staleDecodeStarted = true;
        return staleDeferred;
      };
    });
    staleObserver.observe(staleRoot, { childList: true, subtree: true });
    container.append(stale);
    await stale.updateComplete;
    await waitUntil(() => staleDecodeStarted, 'stale image never entered decode()');
    // Hold the replacement load while the obsolete decode resolves.
    stale.src = TEST_FLAG_SRC_REPLACEMENT;
    await stale.updateComplete;
    resolveStale();
    await Promise.resolve();
    await Promise.resolve();
    await stale.updateComplete;
    const replacementImg = staleRoot.querySelector<HTMLImageElement>('[part="image"]')!;
    expect(stale.loading, 'obsolete decode must not settle replacement source').to.equal(true);
    expect(replacementImg.hasAttribute('hidden')).to.equal(true);
    swallowStaleLoad = false;
    replacementImg.dispatchEvent(new Event('load'));
    await waitUntil(() => !stale.loading);
    expect(replacementImg.getAttribute('src')).to.equal(TEST_FLAG_SRC_REPLACEMENT);
    expect(replacementImg.hasAttribute('hidden')).to.equal(false);

    // Updating a disconnected flag to an unresolvable code reflects data-unresolved in updated().
    const detached = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
    detached.remove();
    detached.country = 'ZZZ';
    await detached.updateComplete;
    expect(detached.hasAttribute('data-unresolved')).to.equal(true);
  });
});
