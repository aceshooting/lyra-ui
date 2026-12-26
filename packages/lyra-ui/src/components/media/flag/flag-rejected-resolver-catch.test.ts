import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-flag.js';
import './flag-peer.js';
import { loadFlagUrl, loadBulkFlagUrl, setFlagUrlResolver } from '../../lr-flag.js';
import { registerLyraFlagPeer } from './flag-peer.js';
import type { LyraFlag } from '../../lr-flag.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { TEST_FLAG_SRC, TEST_FLAG_SRC_REPLACEMENT, captureConsoleWarnings, reopenResolveFailureWarning, img } from '../../../../test/flag-fixtures.js';

beforeEach(() => rearmDevWarnings('lr-flag-peer'));

function assertiveAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

expectLocaleFallback('de', ['loading']);

expectLocaleFallback('fr', ['loading']);

describe('src (pre-resolved URL, bypasses the peer-package lookup)', () => {
  it('loads the direct source without a peer lookup, ignoring country/language', async () => {
    const el = (await fixture(
      html`<lr-flag src=${TEST_FLAG_SRC} country="fr" label="Custom"></lr-flag>`,
    )) as LyraFlag;
    expect(el.getAttribute('aria-busy')).to.equal('true');
    const image = await img(el);
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(image.getAttribute('src')).to.equal(TEST_FLAG_SRC);
    expect(image.getAttribute('alt')).to.equal('Custom');
  });

  it('fails visibly for an unsafe pre-resolved src URL', async () => {
    const el = (await fixture(html`<lr-flag src="javascript:alert(1)"></lr-flag>`)) as LyraFlag;
    expect((el.shadowRoot!.querySelector('img')) == null).to.equal(true);
    expect((el.shadowRoot!.querySelector('[part="error"]')) == null).to.be.false;
    expect(el.hasAttribute('data-error')).to.be.true;
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(assertiveAnnouncements(), 'initial state is not a live transition').to.deep.equal([]);
  });

  it('falls back to country/language resolution once src is cleared', async () => {
    const el = (await fixture(html`<lr-flag src=${TEST_FLAG_SRC} country="fr"></lr-flag>`)) as LyraFlag;
    expect(el.shadowRoot!.querySelector('img')!.getAttribute('src')).to.equal(TEST_FLAG_SRC);

    el.src = undefined;
    await el.updateComplete;
    expect(el.getAttribute('aria-busy')).to.equal('true'); // now resolving country="fr" via the peer package

    const image = await img(el);
    expect(image.getAttribute('src')).to.contain('fr.svg');
  });

  it('treats an explicitly empty src as absent so it cannot mask country resolution', async () => {
    const el = await fixture<LyraFlag>(html`<lr-flag src="" country="fr"></lr-flag>`);
    expect((await img(el)).getAttribute('src')).to.contain('fr.svg');
  });

  it('switching src to a new value enters a fresh native loading transaction', async () => {
    const el = (await fixture(html`<lr-flag src=${TEST_FLAG_SRC} label="A"></lr-flag>`)) as LyraFlag;
    await img(el);
    el.src = TEST_FLAG_SRC_REPLACEMENT;
    await el.updateComplete;
    expect(el.getAttribute('aria-busy')).to.equal('true');
    expect((await img(el)).getAttribute('src')).to.equal(TEST_FLAG_SRC_REPLACEMENT);
    expect(el.getAttribute('aria-busy')).to.equal('false');
  });

  it('is not busy while the browser defers its lazy image off-screen, and loads once scrolled into view', async () => {
    // Firefox and WebKit withhold the lazy image this far below the fold; Chromium may fetch it
    // anyway, which also settles as not busy.
    const wrapper = await fixture<HTMLElement>(html`<div style="margin-top:1000vh"><lr-flag src=${TEST_FLAG_SRC} label="A"></lr-flag></div>`);
    const el = wrapper.querySelector('lr-flag') as LyraFlag;
    try {
      await waitUntil(() => el.getAttribute('aria-busy') === 'false', 'a deferred off-screen flag stayed busy');
      // wait-reason: asserting the deferred off-screen flag stays not busy (no load event to await)
      await aTimeout(100);
      expect(el.getAttribute('aria-busy')).to.equal('false');
      wrapper.scrollIntoView();
      await waitUntil(() => !el.loading, 'the flag image never loaded in view');
      expect(el.getAttribute('aria-busy')).to.equal('false');
    } finally {
      window.scrollTo(0, 0);
    }
  });
});

describe('loadFlagUrl (uncached, dependency-injectable)', () => {
  it('resolves the real flagUrl function when the peer package loads', async () => {
    const resolve = await loadFlagUrl(() => import('@aceshooting/lyra-flags'));
    expect(resolve).to.be.a('function');
  });

  it('resolves null when the peer package fails to load, e.g. because it is not installed', async () => {
    const originalWarn = console.warn;
    console.warn = () => {};
    let resolve: Awaited<ReturnType<typeof loadFlagUrl>> | undefined;
    try {
      resolve = await loadFlagUrl(() => Promise.reject(new TypeError("Failed to resolve module specifier '@aceshooting/lyra-flags'")));
    } finally {
      console.warn = originalWarn;
    }
    expect(resolve).to.equal(null);
  });

  it('warns (rather than throwing) when the peer package fails to load', async () => {
    const originalWarn = console.warn;
    const calls: unknown[][] = [];
    console.warn = (...args: unknown[]) => calls.push(args);
    try {
      await loadFlagUrl(() => Promise.reject(new TypeError("Failed to resolve module specifier '@aceshooting/lyra-flags'")));
    } finally {
      console.warn = originalWarn;
    }
    expect(calls.length).to.equal(1);
    expect(calls[0]![0]).to.contain('@aceshooting/lyra-flags');
  });

  it('accepts a validated default-shaped peer and rejects malformed capabilities', async () => {
    const fallback = async () => TEST_FLAG_SRC;
    expect(await loadFlagUrl(() => Promise.resolve({ default: { flagUrl: fallback } }))).to.equal(
      fallback,
    );
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      expect(await loadFlagUrl(() => Promise.resolve({ flagUrl: 'not callable' }))).to.equal(null);
      expect(await loadFlagUrl(() => Promise.resolve({}))).to.equal(null);
      // A primitive or null module namespace carries no capability and never reads fields off it.
      expect(await loadFlagUrl(() => Promise.resolve(null))).to.equal(null);
      expect(await loadFlagUrl(() => Promise.resolve('flagUrl'))).to.equal(null);
      expect(await loadBulkFlagUrl(() => Promise.resolve(7))).to.equal(null);
      // A callable module is accepted as the resolver itself.
      expect(await loadFlagUrl(() => Promise.resolve(fallback))).to.equal(fallback);
    } finally {
      console.warn = originalWarn;
    }
  });

  it('fails closed when a peer namespace capability getter throws', async () => {
    const hostile = {};
    Object.defineProperty(hostile, 'flagUrl', {
      get(): never {
        throw new Error('hostile getter');
      },
    });
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      expect(await loadFlagUrl(() => Promise.resolve(hostile))).to.equal(null);
    } finally {
      console.warn = originalWarn;
    }
  });

});

describe('loadBulkFlagUrl (uncached, dependency-injectable)', () => {
  it('resolves the real createFlagUrlResolver-backed function when the peer package loads', async () => {
    const resolve = await loadBulkFlagUrl(() => import('@aceshooting/lyra-flags'));
    expect(resolve).to.be.a('function');
  });

  it('the resolved function behaves like a normal flagUrl resolver', async () => {
    const resolve = await loadBulkFlagUrl(() => import('@aceshooting/lyra-flags'));
    const direct = await loadFlagUrl(() => import('@aceshooting/lyra-flags'));
    expect(await resolve?.('fr')).to.equal(await direct?.('fr'));
    expect(await resolve?.('zz-not-a-real-code')).to.equal(undefined);
  });

  it('resolves null when the peer package fails to load, e.g. because it is not installed', async () => {
    const originalWarn = console.warn;
    console.warn = () => {};
    let resolve: Awaited<ReturnType<typeof loadBulkFlagUrl>> | undefined;
    try {
      resolve = await loadBulkFlagUrl(() => Promise.reject(new TypeError("Failed to resolve module specifier '@aceshooting/lyra-flags'")));
    } finally {
      console.warn = originalWarn;
    }
    expect(resolve).to.equal(null);
  });

  it('warns (rather than throwing) when the peer package fails to load', async () => {
    const originalWarn = console.warn;
    const calls: unknown[][] = [];
    console.warn = (...args: unknown[]) => calls.push(args);
    try {
      await loadBulkFlagUrl(() => Promise.reject(new TypeError("Failed to resolve module specifier '@aceshooting/lyra-flags'")));
    } finally {
      console.warn = originalWarn;
    }
    expect(calls.length).to.equal(1);
    expect(calls[0]![0]).to.contain('@aceshooting/lyra-flags');
  });

  it('accepts a validated default-shaped peer and rejects malformed capabilities', async () => {
    const fallback = () => async () => TEST_FLAG_SRC;
    const resolve = await loadBulkFlagUrl(() =>
      Promise.resolve({ default: { createFlagUrlResolver: fallback } }),
    );
    expect(await resolve?.('anything')).to.equal(TEST_FLAG_SRC);
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      expect(
        await loadBulkFlagUrl(() => Promise.resolve({ createFlagUrlResolver: 'not callable' })),
      ).to.equal(null);
      expect(await loadBulkFlagUrl(() => Promise.resolve({}))).to.equal(null);
    } finally {
      console.warn = originalWarn;
    }
  });

  it('fails closed when a peer namespace capability getter throws', async () => {
    const hostile = {};
    Object.defineProperty(hostile, 'createFlagUrlResolver', {
      get(): never {
        throw new Error('hostile getter');
      },
    });
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      expect(await loadBulkFlagUrl(() => Promise.resolve(hostile))).to.equal(null);
    } finally {
      console.warn = originalWarn;
    }
  });

  it('fails closed when a validated peer resolver factory throws during initialization', async () => {
    const originalWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    try {
      const resolved = await loadBulkFlagUrl(() => Promise.resolve({
        createFlagUrlResolver(): never {
          throw new Error('resolver table failed to initialize');
        },
      }));
      expect(resolved).to.equal(null);
      expect(warnings.join(' ')).to.contain('createFlagUrlResolver');
      expect(warnings.join(' ')).to.contain('version mismatch');
    } finally {
      console.warn = originalWarn;
    }
  });
});

describe('flag-peer-bulk-standard.js (tier-committed bulk registration entry)', () => {
  afterEach(() => setFlagUrlResolver(registerLyraFlagPeer()));

  it('registers a bulk resolver that agrees with the ./standard tier entry', async () => {
    const { registerLyraFlagStandardBulkPeer } = await import('./flag-peer-bulk-standard.js');
    const resolve = await registerLyraFlagStandardBulkPeer();
    expect(resolve).to.be.a('function');
    const tierEntry = await loadFlagUrl(() => import('@aceshooting/lyra-flags/standard'));
    expect(await resolve!('fr')).to.equal(await tierEntry!('fr'));
    expect(await resolve!('zz-not-a-real-code')).to.equal(undefined);
  });

  it('resolves an emblem code to the standard asset even when fidelity asks for another tier', async () => {
    const { registerLyraFlagStandardBulkPeer } = await import('./flag-peer-bulk-standard.js');
    const resolve = await registerLyraFlagStandardBulkPeer();
    const tierEntry = await loadFlagUrl(() => import('@aceshooting/lyra-flags/standard'));
    const standardUrl = await tierEntry!('es');
    expect(await resolve!('es', { variant: 'detailed' })).to.equal(standardUrl);
    expect(await resolve!('es', { variant: 'compact' })).to.equal(standardUrl);
  });

  it('renders a mounted flag through the registered resolver, without the peer-failure error', async () => {
    const { registerLyraFlagStandardBulkPeer } = await import('./flag-peer-bulk-standard.js');
    setFlagUrlResolver(registerLyraFlagStandardBulkPeer());
    const el = await fixture<LyraFlag>(html`<lr-flag country="es" fidelity="detailed"></lr-flag>`);
    const tierEntry = await loadFlagUrl(() => import('@aceshooting/lyra-flags/standard'));
    expect((await img(el)).getAttribute('src')).to.equal(await tierEntry!('es'));
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.be.true;
  });
});

/**
 * Regression: the image frame's inset ring used the generic `--lr-size-1px` token instead of the
 * documented `--lr-border-width-thin` retheme input, so retuning `--lr-theme-border-width-thin`
 * silently left the ring's thickness unchanged.
 */
describe('image frame ring border-width token', () => {
  afterEach(() => setFlagUrlResolver(registerLyraFlagPeer()));

  it('tracks --lr-theme-border-width-thin for the image frame ring', async () => {
    setFlagUrlResolver(async () => TEST_FLAG_SRC);
    const el = (await fixture(
      html`<lr-flag data-lr-theme-scope country="fr" style="--lr-theme-border-width-thin: 4px"></lr-flag>`,
    )) as LyraFlag;
    await img(el);
    const ring = el.shadowRoot!.querySelector('.ring') as HTMLElement;
    expect(getComputedStyle(ring).boxShadow).to.contain('4px');
  });

  it('paints the decorative frame ring in the subtle border tier', async () => {
    setFlagUrlResolver(async () => TEST_FLAG_SRC);
    const el = (await fixture(
      html`<lr-flag data-lr-theme-scope
        country="fr"
        style="--lr-theme-color-surface-border-subtle: rgb(1, 2, 3); --lr-theme-color-surface-border: rgb(7, 8, 9)"
      ></lr-flag>`,
    )) as LyraFlag;
    await img(el);
    const ring = el.shadowRoot!.querySelector('.ring') as HTMLElement;
    expect(getComputedStyle(ring).boxShadow).to.contain('rgb(1, 2, 3)');
    expect(getComputedStyle(ring).boxShadow).to.not.contain('rgb(7, 8, 9)');
  });
});

describe('live resolver registration', () => {
  afterEach(() => setFlagUrlResolver(registerLyraFlagPeer()));

  it('recovers a mounted peer-missing flag as soon as a resolver is registered', async () => {
    const { result: el, warnings } = await captureConsoleWarnings(async () => {
      setFlagUrlResolver(null);
      const mounted = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
      await waitUntil(() => !!mounted.shadowRoot!.querySelector('[part="error"]'));
      return mounted;
    });
    expect(warnings.length).to.equal(1);

    setFlagUrlResolver(async () => TEST_FLAG_SRC);
    const image = await img(el);
    expect(image.getAttribute('src')).to.equal(TEST_FLAG_SRC);
    expect(el.hasAttribute('data-error')).to.be.false;
  });

  it('ignores an old resolver result after a new resolver generation wins', async () => {
    let settleOld: ((value: string) => void) | undefined;
    setFlagUrlResolver(
      () => new Promise<string>((resolve) => {
        settleOld = resolve;
      }),
    );
    const el = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
    await waitUntil(() => settleOld !== undefined);

    setFlagUrlResolver(async () => TEST_FLAG_SRC_REPLACEMENT);
    expect((await img(el)).getAttribute('src')).to.equal(TEST_FLAG_SRC_REPLACEMENT);
    settleOld!(TEST_FLAG_SRC);
    // wait-reason: asserting a stale resolver result does not overwrite the replacement src
    await aTimeout(20);
    expect(el.shadowRoot!.querySelector('img')!.getAttribute('src')).to.equal(
      TEST_FLAG_SRC_REPLACEMENT,
    );
  });

  it('observes the latest resolver generation after reconnect', async () => {
    const { result: el, warnings } = await captureConsoleWarnings(async () => {
      setFlagUrlResolver(null);
      const mounted = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
      await waitUntil(() => !!mounted.shadowRoot!.querySelector('[part="error"]'));
      return mounted;
    });
    expect(warnings.length).to.equal(1);
    const parent = el.parentElement!;
    el.remove();
    setFlagUrlResolver(async () => TEST_FLAG_SRC);
    parent.append(el);
    expect((await img(el)).getAttribute('src')).to.equal(TEST_FLAG_SRC);
  });
});

describe('connection-scoped source transactions', () => {
  afterEach(() => setFlagUrlResolver(registerLyraFlagPeer()));

  it('does not resolve a country written while detached and restarts it after reconnect', async () => {
    let calls = 0;
    setFlagUrlResolver(async () => {
      calls++;
      return TEST_FLAG_SRC;
    });
    const el = await fixture<LyraFlag>(html`<lr-flag></lr-flag>`);
    const parent = el.parentElement!;
    el.remove();
    el.country = 'fr';
    await el.updateComplete;
    await aTimeout(0);
    expect(calls).to.equal(0);
    expect(el.shadowRoot!.querySelector('img') === null).to.be.true;

    parent.append(el);
    await waitUntil(() => calls === 1);
    expect((await img(el)).getAttribute('src')).to.equal(TEST_FLAG_SRC);
  });

  it('does not render a direct source written while detached and starts it after reconnect', async () => {
    const el = await fixture<LyraFlag>(html`<lr-flag></lr-flag>`);
    const parent = el.parentElement!;
    el.remove();
    el.src = '/detached-flag.svg';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('img') === null).to.be.true;

    parent.append(el);
    await el.updateComplete;
    const current = el.shadowRoot!.querySelector('img')!;
    expect(current.getAttribute('src')).to.equal('/detached-flag.svg');
    current.dispatchEvent(new Event('load'));
    await el.updateComplete;
    expect(el.getAttribute('aria-busy')).to.equal('false');
  });

  it('ignores a peer result that settles detached and starts a fresh request on reconnect', async () => {
    const resolvers: Array<(value: string) => void> = [];
    setFlagUrlResolver(
      () => new Promise<string>((resolve) => resolvers.push(resolve)),
    );
    const el = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
    await waitUntil(() => resolvers.length === 1);
    const parent = el.parentElement!;
    el.remove();
    resolvers[0]!(TEST_FLAG_SRC);
    // wait-reason: asserting a detached element ignores a late resolver result
    await aTimeout(20);
    expect(el.shadowRoot!.querySelector('img') === null).to.be.true;

    parent.append(el);
    await waitUntil(() => resolvers.length === 2);
    resolvers[1]!(TEST_FLAG_SRC_REPLACEMENT);
    expect((await img(el)).getAttribute('src')).to.equal(TEST_FLAG_SRC_REPLACEMENT);
  });

  it('ignores native terminal events delivered detached and remounts the image on reconnect', async () => {
    const el = await fixture<LyraFlag>(html`<lr-flag src="/pending-flag.svg"></lr-flag>`);
    const firstImage = el.shadowRoot!.querySelector('img')!;
    const parent = el.parentElement!;
    el.remove();
    await aTimeout(0);
    firstImage.dispatchEvent(new Event('error'));
    expect(el.hasAttribute('data-error')).to.be.false;

    parent.append(el);
    await el.updateComplete;
    const current = el.shadowRoot!.querySelector('img')!;
    expect(current === firstImage).to.be.false;
    current.dispatchEvent(new Event('load'));
    await el.updateComplete;
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(current.hasAttribute('hidden')).to.be.false;
  });
});

describe('a rejected resolver (the willUpdate() .catch() handling)', () => {
  // The real `@aceshooting/lyra-flags` peer's `flagUrl(code)` never actually rejects (an unknown
  // code just resolves `undefined`), so `loadFlagUrl()`'s own try/catch -- which only guards the
  // *import* step -- cannot exercise a resolver function that itself rejects.
  // The public peer-registration seam supplies a rejecting resolver at the exact boundary the
  // component uses, without shipping a test-only runtime export.
  afterEach(() => {
    // Restore the real cached resolver for every later test in this file/suite.
    setFlagUrlResolver(registerLyraFlagPeer());
  });

  it('does not leave an unhandled promise rejection when the resolver function itself rejects, matching the baseline (peer-missing) behavior of resolving to loading=false', async () => {
    setFlagUrlResolver(
      async () => {
        throw new Error('network failure');
      },
    );
    let caught: unknown;
    const onUnhandled = (e: PromiseRejectionEvent) => (caught = e.reason);
    const originalWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    reopenResolveFailureWarning();
    window.addEventListener('unhandledrejection', onUnhandled);
    let el!: LyraFlag;
    try {
      el = (await fixture(html`<lr-flag country="fr"></lr-flag>`)) as LyraFlag;
      // Give the rejection every chance to surface as an unhandled rejection before asserting.
      // wait-reason: asserting no unhandledrejection surfaces after the failed resolve
      await aTimeout(50);
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
      console.warn = originalWarn;
    }
    expect(caught, 'no unhandledrejection event should have fired').to.be.undefined;
    expect(warnings.join('\n')).to.include('failed to resolve a flag URL for "fr"');
    expect(el.loading).to.be.false;
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect((el.shadowRoot!.querySelector('img')) == null).to.equal(true);
  });

  it('reports a rejected resolver once for many flags rather than once per element', async () => {
    setFlagUrlResolver(
      async () => {
        throw new Error('network failure');
      },
    );
    reopenResolveFailureWarning();
    const { warnings } = await captureConsoleWarnings(async () => {
      const wrapper = (await fixture(html`
        <div><lr-flag country="fr"></lr-flag><lr-flag country="de"></lr-flag><lr-flag country="it"></lr-flag></div>
      `)) as HTMLElement;
      await waitUntil(() => wrapper.querySelectorAll('lr-flag').length === 3
        && [...wrapper.querySelectorAll('lr-flag')].every((flag) => flag.shadowRoot!.querySelector('[part="error"]')));
    });
    expect(warnings.filter((warning) => warning.includes('failed to resolve a flag URL')).length).to.be.at.most(1);
  });

  it('fails closed visibly and appends each localized resolver failure to the light-DOM sink', async () => {
    setFlagUrlResolver(
      async () => {
        throw new Error('network failure');
      },
    );
    const originalWarn = console.warn;
    console.warn = () => {};
    let el!: LyraFlag;
    try {
      el = (await fixture(html`
        <lr-flag
          country="fr"
          .strings=${{ flagLoadError: 'Impossible de charger le drapeau.' }}
        ></lr-flag>
      `)) as LyraFlag;
      await waitUntil(() => !!el.shadowRoot!.querySelector('[part="error"]'));
      el.country = 'de';
      await el.updateComplete;
      await waitUntil(() => assertiveAnnouncements().length === 2);
    } finally {
      console.warn = originalWarn;
    }
    const error = el.shadowRoot!.querySelector('[part="error"]')!;
    expect(error.getAttribute('role')).to.equal(null);
    expect(error.textContent).to.equal('Impossible de charger le drapeau.');
    expect(assertiveAnnouncements()).to.deep.equal([
      'Impossible de charger le drapeau.',
      'Impossible de charger le drapeau.',
    ]);
  });

  it('renders a real English sentence, not the raw key name, when no locale is registered', async () => {
    // Every other test here supplies `.strings`, which masked a missing DEFAULT_STRINGS entry:
    // resolveLyraString() falls back to the key itself, so [part="error"] read "flagLoadError".
    const { result: el, warnings } = await captureConsoleWarnings(async () => {
      setFlagUrlResolver(null);
      const mounted = (await fixture(html`<lr-flag country="fr"></lr-flag>`)) as LyraFlag;
      await waitUntil(() => !!mounted.shadowRoot!.querySelector('[part="error"]'));
      return mounted;
    });
    expect(warnings.length).to.equal(1);
    const text = el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim();
    expect(text).to.not.equal('flagLoadError');
    expect(text).to.equal('Flag unavailable');
  });

  it('distinguishes a missing resolver from a valid resolver returning no flag', async () => {
    const { result: missing, warnings } = await captureConsoleWarnings(async () => {
      setFlagUrlResolver(null);
      const mounted = (await fixture(html`
        <lr-flag country="fr" .strings=${{ flagLoadError: 'Flags unavailable.' }}></lr-flag>
      `)) as LyraFlag;
      await waitUntil(() => !!mounted.shadowRoot!.querySelector('[part="error"]'));
      return mounted;
    });
    expect(warnings.length).to.equal(1);
    expect(missing.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
      'Flags unavailable.',
    );

    setFlagUrlResolver(async () => undefined);
    const unknown = (await fixture(html`
      <lr-flag country="zz" .strings=${{ flagLoadError: 'Flags unavailable.' }}></lr-flag>
    `)) as LyraFlag;
    await waitUntil(() => !unknown.loading);
    expect((unknown.shadowRoot!.querySelector('[part="error"]')) === (null)).to.equal(true);
    expect((unknown.shadowRoot!.querySelector('img')) === (null)).to.equal(true);
  });

  it('ignores a rejection superseded by a newer country/language/src change (the same resolveToken guard the .then() branch uses), while the still-current call still recovers from its own rejection', async () => {
    const rejecters: Array<(err: unknown) => void> = [];
    setFlagUrlResolver(
      () =>
        new Promise<string | undefined>((_resolve, reject) => {
          rejecters.push(reject);
        }),
    );
    let caught: unknown;
    const onUnhandled = (e: PromiseRejectionEvent) => (caught = e.reason);
    const originalWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    reopenResolveFailureWarning();
    window.addEventListener('unhandledrejection', onUnhandled);
    let el!: LyraFlag;
    try {
      el = (await fixture(html`<lr-flag country="fr"></lr-flag>`)) as LyraFlag;
      await el.updateComplete;
      expect(el.loading, 'still awaiting the fr resolution').to.be.true;

      // Supersede the in-flight 'fr' resolution before it ever settles -- bumps resolveToken.
      el.country = 'de';
      await el.updateComplete;
      expect(el.loading, 'now awaiting the de resolution').to.be.true;
      expect(rejecters.length).to.equal(2);

      // Reject the stale 'fr' call first: the guard must recognize it as superseded and no-op,
      // leaving the still-in-flight 'de' call's loading state untouched.
      rejecters[0]!(new Error('stale fr failure'));
      // wait-reason: asserting a stale rejection leaves loading untouched
      await aTimeout(20);
      expect(el.loading, 'the stale rejection must not touch loading').to.be.true;

      // Now reject the current 'de' call: its own .catch() branch (token === resolveToken) must
      // still fire and recover to loading=false.
      rejecters[1]!(new Error('de failure'));
      await waitUntil(() => !el.loading, 'the current rejection never cleared loading');
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
      console.warn = originalWarn;
    }

    expect(caught, 'no unhandledrejection event should have fired').to.be.undefined;
    expect(warnings.join('\n')).to.not.include('stale fr failure');
    expect(warnings.join('\n')).to.include('failed to resolve a flag URL for "de"');
    expect(el.loading).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('img').length).to.equal(0);
  });
});

describe('alpha-3 country codes and the unresolved fallback', () => {
  // `registerLyraFlagPeer()` takes no arguments -- it only hands back the already-installed
  // `@aceshooting/lyra-flags` resolver -- so passing it a stub object silently discarded it and
  // left these tests running against the real peer package. `setFlagUrlResolver()` is the actual
  // injection seam (same restore idiom as the describes above).
  afterEach(() => setFlagUrlResolver(registerLyraFlagPeer()));

  // A loadable, code-dependent stub asset: the resolved alpha-2 code is embedded in the SVG's
  // <title>, so two codes that map to the same country produce a byte-identical URL and two that
  // do not cannot collide.
  const stubFlagSrc = (code: string) =>
    `data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"%3E%3Ctitle%3E${code}%3C/title%3E%3C/svg%3E`;

  it('resolves an alpha-3 country to the same flag as its alpha-2', async () => {
    // Length alone disambiguates the two ISO 3166-1 code spaces, so no format hint is needed.
    setFlagUrlResolver(async (code: string) => stubFlagSrc(code));
    const alpha3 = (await fixture(html`<lr-flag country="FRA"></lr-flag>`)) as LyraFlag;
    const alpha2 = (await fixture(html`<lr-flag country="fr"></lr-flag>`)) as LyraFlag;
    await waitUntil(() => alpha3.shadowRoot!.querySelector('img') !== null);
    await waitUntil(() => alpha2.shadowRoot!.querySelector('img') !== null);
    const resolved = alpha3.shadowRoot!.querySelector('img')!.getAttribute('src')!;
    expect(
      resolved,
      'alpha-3 reaches the same asset as alpha-2'
    ).to.equal(alpha2.shadowRoot!.querySelector('img')!.getAttribute('src'));
    // Discriminating: two equal strings prove nothing unless the code that reached the resolver is
    // the alpha-2 form.
    expect(
      decodeURIComponent(resolved).includes('<title>fr</title>'),
      'FRA was mapped to fr before the resolver ever saw it'
    ).to.be.true;
  });

  it('marks a code that cannot resolve as unresolved rather than an error', async () => {
    setFlagUrlResolver(async (code: string) => stubFlagSrc(code));
    // SUN is the withdrawn code for the former Soviet Union: real data in a longitudinal dataset,
    // not a mistake, so it must not render error wording.
    const el = (await fixture(html`<lr-flag country="SUN"></lr-flag>`)) as LyraFlag;
    await el.updateComplete;
    expect(el.hasAttribute('data-unresolved'), 'reflects the unresolved state').to.be.true;
    expect(el.hasAttribute('data-error'), 'and is not an error').to.be.false;
    expect(
      el.shadowRoot!.querySelector('[part="error"]') === null,
      'no localized error wording is rendered'
    ).to.be.true;
  });

  it('renders slotted fallback content in place of the flag', async () => {
    setFlagUrlResolver(async (code: string) => stubFlagSrc(code));
    const el = (await fixture(html`
      <lr-flag country="SUN"><span slot="fallback" id="ph">—</span></lr-flag>
    `)) as LyraFlag;
    await el.updateComplete;
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="fallback"]');
    expect(slot, 'the fallback slot renders').to.exist;
    expect(
      slot!.assignedElements({ flatten: true }).map((node) => node.id),
      'the placeholder is assigned'
    ).to.deep.equal(['ph']);
  });

  it('renders the fallback property as a placeholder image when no slot content is given', async () => {
    setFlagUrlResolver(async (code: string) => stubFlagSrc(code));
    const el = (await fixture(
      html`<lr-flag country="SUN" fallback="/placeholder.svg"></lr-flag>`
    )) as LyraFlag;
    await el.updateComplete;
    const image = el.shadowRoot!.querySelector<HTMLImageElement>('[part="fallback-image"]');
    expect(image, 'placeholder image renders').to.exist;
    expect(image!.getAttribute('src')).to.equal('/placeholder.svg');
  });

  it('sizes and clips a fallback image exactly like the primary image for both flag shapes', async () => {
    setFlagUrlResolver(async (code: string) => stubFlagSrc(code));

    for (const shape of ['rect', 'circle'] as const) {
      const primary = (await fixture(html`
        <lr-flag
          src=${TEST_FLAG_SRC}
          shape=${shape}
          style="font-size: 30px; --lr-flag-object-fit: contain"
        ></lr-flag>
      `)) as LyraFlag;
      const fallback = (await fixture(html`
        <lr-flag
          country="SUN"
          fallback="/placeholder.svg"
          shape=${shape}
          style="font-size: 30px; --lr-flag-object-fit: contain"
        ></lr-flag>
      `)) as LyraFlag;
      await primary.updateComplete;
      await fallback.updateComplete;
      const primaryImage = primary.shadowRoot!.querySelector<HTMLImageElement>('[part="image"]')!;
      const fallbackImage = fallback.shadowRoot!
        .querySelector<HTMLImageElement>('[part="fallback-image"]')!;
      const primaryStyle = getComputedStyle(primaryImage);
      const fallbackStyle = getComputedStyle(fallbackImage);
      const hostBox = fallback.getBoundingClientRect();
      const imageBox = fallbackImage.getBoundingClientRect();

      expect(fallbackStyle.display, `${shape} display`).to.equal(primaryStyle.display);
      expect(fallbackStyle.objectFit, `${shape} object-fit`).to.equal(primaryStyle.objectFit);
      expect(fallbackStyle.borderRadius, `${shape} clipping`).to.equal(primaryStyle.borderRadius);
      expect(imageBox.width, `${shape} inline size`).to.be.closeTo(hostBox.width, 1);
      expect(imageBox.height, `${shape} block size`).to.be.closeTo(hostBox.height, 1);
    }
  });

  it('leaves a resolvable code untouched, so the fallback is inert by default', async () => {
    setFlagUrlResolver(async (code: string) => stubFlagSrc(code));
    const el = (await fixture(
      html`<lr-flag country="fr" fallback="/placeholder.svg"></lr-flag>`
    )) as LyraFlag;
    await waitUntil(() => el.shadowRoot!.querySelector('img[part="image"]') !== null);
    expect(el.hasAttribute('data-unresolved'), 'a real code is never unresolved').to.be.false;
    expect(
      el.shadowRoot!.querySelector('[part="fallback-image"]') === null,
      'the placeholder stays out of the DOM'
    ).to.be.true;
  });

  it('transitions to the unresolved fallback state when the installed resolver returns undefined (e.g. AC, TA, XK)', async () => {
    setFlagUrlResolver(registerLyraFlagPeer());
    for (const code of ['AC', 'TA', 'XK'] as const) {
      const el = await fixture<LyraFlag>(html`
        <lr-flag country=${code} fallback="/placeholder.svg">
          <span slot="fallback" class="ph">${code}</span>
        </lr-flag>
      `);
      await waitUntil(() => !el.loading && el.hasAttribute('data-unresolved'));
      expect(el.hasAttribute('data-error'), `${code} is unresolved, not an error`).to.be.false;
      expect(el.getAttribute('aria-busy')).to.equal('false');
      expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.be.true;
      expect(el.shadowRoot!.querySelector('slot[name="fallback"]') !== null).to.be.true;

      const withFallbackImage = await fixture<LyraFlag>(html`
        <lr-flag country=${code} fallback="/placeholder.svg"></lr-flag>
      `);
      await waitUntil(() => !withFallbackImage.loading && withFallbackImage.hasAttribute('data-unresolved'));
      expect(
        withFallbackImage.shadowRoot!.querySelector<HTMLImageElement>('[part="fallback-image"]')?.getAttribute('src'),
      ).to.equal('/placeholder.svg');
    }

    // Recovering from a resolver-unresolved code clears data-unresolved cleanly.
    const recovering = await fixture<LyraFlag>(html`<lr-flag country="XK"></lr-flag>`);
    await waitUntil(() => !recovering.loading && recovering.hasAttribute('data-unresolved'));
    recovering.country = 'FR';
    await waitUntil(() => recovering.shadowRoot!.querySelector('img[part="image"]') !== null);
    expect(recovering.hasAttribute('data-unresolved')).to.be.false;
  });
});

describe('missing-resolver diagnostic', () => {
  let originalWarn: typeof console.warn;
  let warnings: string[];

  beforeEach(() => {
    warnings = [];
    originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
  });

  afterEach(() => {
    console.warn = originalWarn;
    setFlagUrlResolver(registerLyraFlagPeer());
  });

  it('warns once, naming the code and the peer entry, when no resolver is registered', async () => {
    setFlagUrlResolver(null);
    const el = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part="error"]'));

    expect(warnings.length, 'exactly one warning').to.equal(1);
    expect(warnings[0]).to.contain('fr');
    expect(warnings[0]).to.contain('flag-peer');
  });

  it('warns once for a whole page of unresolvable flags, not once per element', async () => {
    setFlagUrlResolver(null);
    const host = await fixture<HTMLElement>(html`<div>
      <lr-flag country="fr"></lr-flag>
      <lr-flag country="de"></lr-flag>
      <lr-flag country="it"></lr-flag>
    </div>`);
    const flags = Array.from(host.querySelectorAll<LyraFlag>('lr-flag'));
    await Promise.all(
      flags.map((flag) => waitUntil(() => !!flag.shadowRoot!.querySelector('[part="error"]'))),
    );

    expect(warnings.length, 'one warning for three flags').to.equal(1);
  });

  it('never warns when a working resolver is registered', async () => {
    setFlagUrlResolver(async () => TEST_FLAG_SRC);
    const el = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
    await img(el);

    expect(warnings, 'a registered resolver is not a fault').to.deep.equal([]);
  });

  it('never warns for a pre-resolved src', async () => {
    setFlagUrlResolver(null);
    const el = await fixture<LyraFlag>(
      html`<lr-flag src=${TEST_FLAG_SRC} label="Test"></lr-flag>`,
    );
    await el.updateComplete;
    // wait-reason: asserting no warning is ever emitted
    await aTimeout(20);

    expect(warnings, 'src bypasses the resolver entirely').to.deep.equal([]);
  });

  it('never warns for a well-formed but unmapped code, which is data rather than a defect', async () => {
    setFlagUrlResolver(null);
    const el = await fixture<LyraFlag>(html`<lr-flag country="ZZZ"></lr-flag>`);
    await el.updateComplete;
    // wait-reason: asserting no warning is ever emitted
    await aTimeout(20);

    expect(el.hasAttribute('data-unresolved'), 'still reflects the unresolved state').to.be.true;
    expect(warnings, 'an unmapped code must stay silent').to.deep.equal([]);
  });

  it('stays silent in production (no Lit dev-mode signal), not just when a resolver is registered', async () => {
    type LitWarningGlobal = { litIssuedWarnings?: Set<string> };
    const savedLitIssuedWarnings = (globalThis as LitWarningGlobal).litIssuedWarnings;
    delete (globalThis as LitWarningGlobal).litIssuedWarnings;
    try {
      setFlagUrlResolver(null);
      const el = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
      await waitUntil(() => !!el.shadowRoot!.querySelector('[part="error"]'));

      expect(warnings, 'gated behind the shared dev-mode signal, like every sibling diagnostic').to.deep.equal([]);
    } finally {
      (globalThis as LitWarningGlobal).litIssuedWarnings = savedLitIssuedWarnings;
    }
  });
});
