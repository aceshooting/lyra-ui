import { twoFrames } from '../../../../test/frames.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-include.js';
import type { LyraInclude } from '../../lr-include.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import type { HtmlSanitizer } from '../../../internal/optional-peer-capabilities.js';
import { nextId } from '../../../internal/a11y.js';
import { __clearIncludeResourceCacheForTesting } from './include-resource.js';
import { response, abortError } from '../../../../test/include-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-include', 'cache');

describe('lr-include', () => {
  it('builds selection quote context from its light-DOM content', async () => {
    const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
    const paragraph = document.createElement('p');
    paragraph.textContent = 'First match and second match';
    el.append(paragraph);
    expect(await el.search('match')).to.equal(2);
    const textNode = paragraph.firstChild!;
    const range = document.createRange();
    range.setStart(textNode, 23);
    range.setEnd(textNode, 28);
    const anchor = (el as unknown as { computeSelectionAnchor(range: Range, text: string): { prefix?: string; quote?: string } | null })
      .computeSelectionAnchor(range, 'match');
    expect(anchor?.quote).to.equal('match');
    expect(anchor?.prefix).to.equal('First match and second');
  });

  afterEach(() => {
    __setDompurifyImporterForTesting();
    __clearIncludeResourceCacheForTesting();
  });

  it('is a no-op when src is unset: no fetch, no aria-busy', async () => {
    let called = false;
    const original = window.fetch;
    window.fetch = (() => { called = true; return Promise.reject(new Error('fetch should not be called')); }) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      await el.updateComplete;
      await twoFrames();
      expect(called).to.equal(false);
      expect(el.getAttribute('aria-busy')).to.equal('false');
      el.src = '   ';
      await twoFrames();
      expect(called, 'whitespace-only src is also empty').to.equal(false);
      expect(el.getAttribute('aria-busy')).to.equal('false');
    } finally { window.fetch = original; }
  });

  it('retains included content when src is removed and loads a later replacement', async () => {
    const original = window.fetch;
    let requests = 0, loads = 0, errors = 0;
    window.fetch = (() => Promise.resolve(response(`<p>Document ${++requests}</p>`))) as typeof window.fetch;
    try {
      const element = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      element.addEventListener('lr-load', () => { loads++; });
      element.addEventListener('lr-error', () => { errors++; });
      const first = oneEvent(element, 'lr-load');
      element.setAttribute('src', '/attribute-first.html');
      await first;
      expect(element.textContent).to.equal('Document 1');
      element.removeAttribute('src');
      await element.updateComplete;
      await twoFrames();
      expect(element.textContent).to.equal('Document 1');
      expect(element.getAttribute('aria-busy')).to.equal('false');
      expect(requests).to.equal(1); expect(loads).to.equal(1); expect(errors).to.equal(0);
      const replacement = oneEvent(element, 'lr-load');
      element.setAttribute('src', '/attribute-second.html');
      await replacement;
      expect(element.textContent).to.equal('Document 2');
      expect(requests).to.equal(2); expect(loads).to.equal(2); expect(errors).to.equal(0);
    } finally { window.fetch = original; }
  });

  it('shows author-supplied fallback content and sets aria-busy while a fetch is in flight', async () => {
    const original = window.fetch;
    let resolveFetch!: (value: Response) => void;
    window.fetch = (() => new Promise<Response>((resolve) => { resolveFetch = resolve; })) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/pending.html">Loading…</lr-include>`);
      await waitUntil(() => el.getAttribute('aria-busy') === 'true');
      expect(el.getAttribute('aria-busy')).to.equal('true');
      expect(el.textContent).to.equal('Loading…');
      resolveFetch(response('<p>Done</p>'));
      await waitUntil(() => el.querySelector('p') !== null);
    } finally { window.fetch = original; }
  });

  it('fetches, sanitizes, and emits lr-load with the resolved src', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response(`
      <style>@import url(https://example.test/escape.css); lr-include { display:none }</style>
      <h1 style="background:url(https://example.test/pixel.png)">Safe</h1>
      <img src="https://example.test/image.png"><script>alert(1)</script>
    `))) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      const loadPromise = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/a.html';
      const event = await loadPromise;
      expect(event.detail.src).to.equal('https://example.test/a.html');
      // Light DOM, not shadow DOM: the fetched fragment becomes the host's
      // own children, projected through the shadow root's default <slot>.
      expect((el.querySelector('script')) == null).to.equal(true);
      expect(el.querySelector('h1')!.textContent).to.equal('Safe');
      expect(el.querySelectorAll('style').length).to.equal(0);
      expect(el.querySelector('h1')!.hasAttribute('style')).to.equal(false);
      expect(el.querySelector('img')!.hasAttribute('src')).to.equal(false);
      expect(el.getAttribute('aria-busy')).to.equal('false');
    } finally { window.fetch = original; }
  });

  it('strips name attributes from fetched content so it cannot clobber window properties', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<p>kept</p><img name="lrIncludeClobber" alt="x"><form name="lrIncludeForm"></form>'))) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/named.html';
      await loaded;
      expect(el.textContent).to.contain('kept');
      expect(el.querySelectorAll('[name]').length).to.equal(0);
      expect((window as unknown as Record<string, unknown>)['lrIncludeClobber']).to.equal(undefined);
    } finally {
      window.fetch = original;
    }
  });

  it('invalidates an active search after fetched light-DOM content is replaced', async () => {
    const original = window.fetch;
    let body = '<p>needle</p>';
    window.fetch = (() => Promise.resolve(response(body))) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      let searchChanges = 0;
      let lastMatchCount = -1;
      el.addEventListener('lr-search-change', (event) => {
        searchChanges++;
        lastMatchCount = (event as CustomEvent<{ matchCount: number }>).detail.matchCount;
      });
      const firstLoad = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/first.html';
      await firstLoad;
      expect(await el.search('needle')).to.equal(1);

      body = '<p>replacement</p>';
      const secondLoad = oneEvent(el, 'lr-load');
      el.src = 'https://example.test/second.html';
      await secondLoad;
      await waitUntil(() => searchChanges >= 2);

      expect(lastMatchCount).to.equal(0);
      expect(await el.searchNext()).to.be.false;
    } finally {
      window.fetch = original;
    }
  });

  it('defaults mode to same-origin when the attribute is unset', async () => {
    const original = window.fetch;
    const calls: (RequestInit | undefined)[] = [];
    window.fetch = ((_url: string, init?: RequestInit) => { calls.push(init); return Promise.resolve(response('<p>ok</p>')); }) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/default-mode.html"></lr-include>`);
      await waitUntil(() => calls.length > 0);
      await el.updateComplete;
      expect(calls[0]?.mode).to.equal('same-origin');
    } finally { window.fetch = original; }
  });

  it('forwards an explicit mode to fetch', async () => {
    const original = window.fetch;
    const calls: (RequestInit | undefined)[] = [];
    window.fetch = ((_url: string, init?: RequestInit) => { calls.push(init); return Promise.resolve(response('<p>ok</p>')); }) as typeof window.fetch;
    try {
      await fixture<LyraInclude>(html`<lr-include src="https://example.test/cors-mode.html" mode="cors"></lr-include>`);
      await waitUntil(() => calls.length > 0);
      expect(calls[0]?.mode).to.equal('cors');
    } finally { window.fetch = original; }
  });

  it('drops a stale response when src changes before the first request resolves', async () => {
    const original = window.fetch;
    const signals: (AbortSignal | null | undefined)[] = [];
    let resolveSecond!: (value: Response) => void;
    window.fetch = ((url: string, init?: RequestInit) => {
      signals.push(init?.signal);
      if (url === 'https://example.test/first.html') {
        // Never resolves on its own; only settles if the caller aborts it.
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(abortError()));
        });
      }
      return new Promise<Response>((resolve) => { resolveSecond = resolve; });
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/first.html"></lr-include>`);
      await waitUntil(() => signals.length > 0);
      el.src = 'https://example.test/second.html';
      await waitUntil(() => signals.length > 1);
      expect(signals[0]?.aborted, 'the first request should have been aborted').to.equal(true);

      resolveSecond(response('<h1>Second</h1>'));
      await waitUntil(() => el.querySelector('h1') !== null);
      expect(el.querySelector('h1')!.textContent).to.equal('Second');
      expect((el.querySelector('p')) == null).to.equal(true);
    } finally { window.fetch = original; }
  });

  it('clears aria-busy when src is cleared to empty while a fetch is still in flight', async () => {
    const original = window.fetch;
    window.fetch = (() => new Promise<Response>(() => { /* never resolves */ })) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/pending.html"></lr-include>`);
      await waitUntil(() => el.getAttribute('aria-busy') === 'true');
      el.src = '';
      await waitUntil(() => el.getAttribute('aria-busy') === 'false');
      expect(el.getAttribute('aria-busy')).to.equal('false');
    } finally { window.fetch = original; }
  });

  it('clears aria-busy when src switches to a blocked scheme while a fetch is still in flight', async () => {
    const original = window.fetch;
    window.fetch = (() => new Promise<Response>(() => { /* never resolves */ })) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/pending.html"></lr-include>`);
      await waitUntil(() => el.getAttribute('aria-busy') === 'true');
      const errorPromise = oneEvent(el, 'lr-include-error');
      el.src = 'javascript:alert(1)';
      const event = await errorPromise;
      expect(event.detail.reason).to.equal('blocked-url');
      expect(el.getAttribute('aria-busy')).to.equal('false');
    } finally { window.fetch = original; }
  });

  it('is a no-op when src is cleared back to empty, leaving prior content untouched', async () => {
    const original = window.fetch;
    let callCount = 0;
    window.fetch = (() => { callCount++; return Promise.resolve(response('<p>content</p>')); }) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/a.html">Fallback</lr-include>`);
      await waitUntil(() => el.querySelector('p') !== null);
      expect(callCount).to.equal(1);
      el.src = '';
      await twoFrames();
      expect(callCount).to.equal(1);
      expect((el.querySelector('p')) != null).to.equal(true);
    } finally { window.fetch = original; }
  });

  it('does not mutate content once disconnected mid-flight, and throws nothing', async () => {
    const original = window.fetch;
    let resolveFetch!: (value: Response) => void;
    window.fetch = (() => new Promise<Response>((resolve) => { resolveFetch = resolve; })) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/slow.html">Fallback</lr-include>`);
      await waitUntil(() => el.getAttribute('aria-busy') === 'true');
      el.remove();
      resolveFetch(response('<h1>Late</h1>'));
      await twoFrames();
      expect((el.querySelector('h1')) == null).to.equal(true);
      expect(el.textContent).to.equal('Fallback');
    } finally { window.fetch = original; }
  });

  it('keeps its loaded content across a same-task DOM move', async () => {
    const original = window.fetch;
    let calls = 0;
    window.fetch = (() => { calls++; return Promise.resolve(response('<h1>Part</h1>')); }) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/part.html"></lr-include>`);
      await waitUntil(() => el.querySelector('h1') !== null);
      let loads = 0;
      el.addEventListener('lr-load', () => { loads++; });
      el.parentElement!.append(document.createElement('span'), el);
      await twoFrames();
      expect(calls).to.equal(1);
      expect(loads).to.equal(0);
      expect(el.querySelector('h1') !== null).to.be.true;
    } finally {
      window.fetch = original;
    }
  });
  it('restarts an interrupted same-src load after reconnecting', async () => {
    const original = window.fetch;
    let calls = 0;
    window.fetch = ((_url: string, init?: RequestInit) => {
      calls++;
      if (calls === 1) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(abortError()));
        });
      }
      return Promise.resolve(response('<h1>Reconnected</h1>'));
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(
        html`<lr-include src="https://example.test/reconnect.html">Fallback</lr-include>`,
      );
      await waitUntil(() => el.getAttribute('aria-busy') === 'true');
      const parent = el.parentElement!;
      el.remove();
      await aTimeout(0);
      parent.append(el);
      await waitUntil(() => el.querySelector('h1') !== null);
      expect(calls).to.equal(2);
      expect(el.querySelector('h1')!.textContent).to.equal('Reconnected');
    } finally { window.fetch = original; }
  });

  it('honors a load scheduled while detached, once reconnected', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<h1>Reconnected</h1>'))) as typeof window.fetch;
    try {
      const el = document.createElement('lr-include') as LyraInclude;
      el.src = 'https://example.test/detached.html';
      await twoFrames();
      expect((el.querySelector('h1')) == null, 'nothing should load while detached').to.equal(true);
      document.body.append(el);
      await waitUntil(() => el.querySelector('h1') !== null);
      expect(el.querySelector('h1')!.textContent).to.equal('Reconnected');
      el.remove();
    } finally { window.fetch = original; }
  });

  it('never sets its own dir attribute', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<p>content</p>'))) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/dir-check.html"></lr-include>`);
      await waitUntil(() => el.querySelector('p') !== null);
      expect(el.hasAttribute('dir')).to.equal(false);
    } finally { window.fetch = original; }
  });

  it('renders default slotted content unchanged (the component introduces no built-in English copy)', async () => {
    const el = await fixture<LyraInclude>(html`<lr-include>Fallback text</lr-include>`);
    expect(el.textContent).to.equal('Fallback text');
  });

  it('normalizes an invalid/typo\'d mode attribute back to same-origin for the actual fetch', async () => {
    const original = window.fetch;
    const calls: (RequestInit | undefined)[] = [];
    window.fetch = ((_url: string, init?: RequestInit) => { calls.push(init); return Promise.resolve(response('<p>ok</p>')); }) as typeof window.fetch;
    try {
      await fixture<LyraInclude>(
        html`<lr-include src="https://example.test/invalid-mode.html" mode="bogus"></lr-include>`,
      );
      await waitUntil(() => calls.length > 0);
      expect(calls[0]?.mode, 'effectiveMode falls back for an unrecognized value').to.equal('same-origin');
    } finally { window.fetch = original; }
  });

  it('reload() is a silent no-op when src is empty', async () => {
    const original = window.fetch;
    let called = false;
    window.fetch = (() => { called = true; return Promise.reject(new Error('fetch should not be called')); }) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      await el.reload();
      expect(called).to.equal(false);
    } finally { window.fetch = original; }
  });

  it('reload() is a silent no-op while the element is disconnected', async () => {
    const host = await fixture<HTMLElement>(html`<div><div id="reload-while-disconnected"><b>Ready</b></div></div>`);
    const original = window.fetch;
    let called = false;
    window.fetch = (() => { called = true; return Promise.reject(new Error('fetch should not be called')); }) as typeof window.fetch;
    try {
      const el = document.createElement('lr-include') as LyraInclude;
      el.src = '#reload-while-disconnected';
      await el.reload();
      expect(called, 'a same-page reload must not fetch while disconnected').to.equal(false);
      expect(el.childElementCount, 'nothing should be cloned while disconnected').to.equal(0);
      let loads = 0;
      el.addEventListener('lr-load', () => { loads++; });
      host.append(el);
      await waitUntil(() => loads > 0);
      expect(loads).to.equal(1);
      expect(el.querySelector('b')?.textContent).to.equal('Ready');
    } finally { window.fetch = original; }
  });

  it('recovers when resolveSource\'s own URL re-parse throws (defensive catch)', async () => {
    // resolveOwnerFetchTarget() already validates and resolves the URL; resolveSource() re-parses
    // the resolved href a final time to split off any #fragment. That reparse of an
    // already-valid absolute href should never throw in practice, but the catch exists in case a
    // patched/foreign URL implementation misbehaves -- verify it fails closed as blocked-url
    // instead of throwing out of load().
    const targetHref = 'https://example.test/defensive-url-catch.html';
    const original = window.fetch;
    let fetchCalled = false;
    window.fetch = (() => { fetchCalled = true; return Promise.reject(new Error('fetch should not be called')); }) as typeof window.fetch;
    const OriginalURL = window.URL;
    class ThrowingURL extends OriginalURL {
      constructor(url: string | URL, base?: string | URL) {
        if (base === undefined && String(url) === targetHref) {
          throw new Error('simulated URL re-parse failure');
        }
        super(url, base);
      }
    }
    window.URL = ThrowingURL as unknown as typeof URL;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      const errorPromise = oneEvent(el, 'lr-include-error');
      el.src = targetHref;
      const event = await errorPromise;
      expect(event.detail.reason).to.equal('blocked-url');
      expect(fetchCalled).to.equal(false);
    } finally {
      window.URL = OriginalURL;
      window.fetch = original;
    }
  });

  // No .strings override test: this component renders no built-in visible
  // text of its own (no localize() call sites at all) -- see the class doc
  // comment for why. aria-busy is a boolean ARIA state, not translatable
  // text.

  it('exposes a part="base" non-layout wrapper', async () => {
    const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
    expect(el.shadowRoot!.querySelector('[part="base"]')).to.exist;
    expect(getComputedStyle(el).display).to.equal('contents');
  });

  it('keeps the shared anchor live region visually hidden once it carries an announcement', async () => {
    const el = await fixture<LyraInclude>(html`<lr-include>Fallback text</lr-include>`);
    // An unresolvable highlight id announces `anchorNotFound` immediately -- no retry loop.
    await el.scrollToAnchor('no-such-highlight');
    await el.updateComplete;
    const region = el.shadowRoot!.querySelector('[part="anchor-live-region"]') as HTMLElement;
    expect((region) != null, 'the mixin live region is rendered').to.equal(true);
    expect(
      (region.textContent ?? '').trim().length,
      'the live region actually carries announcement text',
    ).to.be.greaterThan(0);
    // Rendered geometry, not stylesheet text: an unhidden live region lays out as a normal block
    // and paints its announcement on screen next to the transcluded fragment.
    const rect = region.getBoundingClientRect();
    expect(rect.height, 'live-region block size stays clipped to 1px').to.be.at.most(1);
    expect(rect.width, 'live-region inline size stays clipped to 1px').to.be.at.most(1);
  });

  it('is accessible when idle', async () => {
    const el = await fixture(html`<lr-include></lr-include>`);
    await expect(el).to.be.accessible();
  });

  it('is accessible after a successful load, preserving the fragment’s own semantics', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('<nav><a href="#">Link</a></nav>'))) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/nav.html"></lr-include>`);
      await waitUntil(() => el.querySelector('nav') !== null);
      await expect(el).to.be.accessible();
    } finally { window.fetch = original; }
  });});

it('stops the second failure event when the include source changes during dispatch', async () => {
  const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
  let aliases = 0;
  el.addEventListener('lr-error', () => aliases++);
  el.addEventListener('lr-include-error', () => { el.src = ''; });
  const failure = oneEvent(el, 'lr-include-error');
  el.src = '#absent-section';
  await failure;
  expect(aliases).to.equal(0);
});

it('reports the committed include source when inserting the fragment changes src', async () => {
  const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
  const target = await fixture<HTMLElement>(html`<div id="captured-section"><p>One</p></div>`);
  const replace = el.replaceChildren.bind(el);
  el.replaceChildren = (...nodes) => { replace(...nodes); el.src = ''; };
  const loaded = oneEvent(el, 'lr-load');
  el.src = '#' + target.id;
  expect((await loaded).detail.src).to.equal('#captured-section');
  expect(el.textContent).to.include('One');
});

it('silently ignores a remote fetch rejection after disconnecting mid-flight', async () => {
  const original = window.fetch;
  let rejectFetch!: (reason: unknown) => void;
  window.fetch = (() => new Promise<Response>((_resolve, reject) => { rejectFetch = reject; })) as typeof window.fetch;
  try {
    const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/disconnect-reject.html">Fallback</lr-include>`);
    await waitUntil(() => el.getAttribute('aria-busy') === 'true');
    let errors = 0;
    el.addEventListener('lr-include-error', () => { errors++; });
    el.remove();
    rejectFetch(new Error('network down after disconnect'));
    await twoFrames();
    expect(errors).to.equal(0);
    expect(el.textContent).to.equal('Fallback');
  } finally {
    window.fetch = original;
  }
});

describe('lr-include reload, slot assignment and clone ids', () => {
  afterEach(() => {
    __setDompurifyImporterForTesting();
    __clearIncludeResourceCacheForTesting();
  });

  it('awaits the reload of a src assigned in the same task without a second fetch', async () => {
    const original = window.fetch;
    const requests: string[] = [];
    window.fetch = ((input: RequestInfo | URL) => {
      requests.push(String(input));
      return new Promise<Response>(resolve => setTimeout(() => resolve(response(`<p>${String(input).split('/').pop()}</p>`)), 20));
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/first.html"></lr-include>`);
      await waitUntil(() => el.textContent?.includes('first.html'));
      requests.length = 0;
      el.src = 'https://example.test/second.html';
      await el.reload();
      expect(el.textContent).to.contain('second.html');
      await aTimeout(60);
      expect(requests).to.deep.equal(['https://example.test/second.html']);
      expect(el.textContent).to.contain('second.html');
    } finally { window.fetch = original; }
  });

  it('keeps included elements in the default slot', async () => {
    const root = await fixture<HTMLDivElement>(html`<div>
      <div id="slot-assignment-source"><p slot="named">Assigned paragraph</p></div>
      <lr-include></lr-include>
    </div>`);
    const el = root.querySelector('lr-include') as LyraInclude;
    const loaded = oneEvent(el, 'lr-load');
    el.src = '#slot-assignment-source';
    await loaded;
    const paragraph = el.querySelector('p')!;
    expect(paragraph.hasAttribute('slot')).to.equal(false);
    expect(paragraph.assignedSlot !== null).to.equal(true);
  });

  it('rebases padded local links even from a sanitizer that keeps whitespace, under shared generated ids', async () => {
    const passthrough: HtmlSanitizer = { sanitize: (value: string) => value };
    __setDompurifyImporterForTesting(() => Promise.resolve(passthrough));
    const before = Number(nextId('include-probe').split('-').pop());
    const root = await fixture<HTMLDivElement>(html`<div>
      <div id="padded-passthrough-source"><a href=" #padded-passthrough-target ">Link</a><span id="padded-passthrough-target">Target</span></div>
      <lr-include></lr-include>
    </div>`);
    const el = root.querySelector('lr-include') as LyraInclude;
    const loaded = oneEvent(el, 'lr-load');
    el.src = '#padded-passthrough-source';
    await loaded;
    const target = el.querySelector('span[id]')!;
    expect(el.querySelector('a')!.getAttribute('href')).to.equal(`#${target.id}`);
    const match = /^lr-include-fragment-(\d+)-\d+$/.exec(target.id);
    expect(match !== null, target.id).to.equal(true);
    expect(Number(match![1])).to.be.greaterThan(before);
  });

  it('retires a superseded fetch at once and reloads after a swap back to the first source', async () => {
    const original = window.fetch;
    const requests: { url: string; signal?: AbortSignal | null; finish: () => void }[] = [];
    window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(abortError()));
      requests.push({ url: String(input), signal: init?.signal, finish: () => resolve(response(`<p>load ${requests.length}</p>`)) });
    })) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include src="https://example.test/a.html"></lr-include>`);
      await waitUntil(() => requests.length === 1);
      // Both updates complete before the scheduled load of either one runs.
      const seam = el as unknown as { scheduleAfterUpdate(callback: () => void, key?: string): void };
      const callbacks: (() => void)[] = [];
      seam.scheduleAfterUpdate = (callback) => { callbacks.push(callback); };
      el.src = 'https://example.test/b.html';
      await el.updateComplete;
      expect(requests[0]!.signal?.aborted, 'the superseded fetch stops with the update').to.equal(true);
      el.src = 'https://example.test/a.html';
      await el.updateComplete;
      delete (seam as { scheduleAfterUpdate?: unknown }).scheduleAfterUpdate;
      for (const callback of callbacks) callback();
      await waitUntil(() => requests.length === 2, 'the first source is fetched again');
      expect(requests.map(({ url }) => url)).to.deep.equal(['https://example.test/a.html', 'https://example.test/a.html']);
      requests[1]!.finish();
      await waitUntil(() => el.textContent?.includes('load 2'));
    } finally { window.fetch = original; }
  });

  it('fetches once for a reload() called in the task that reconnects it', async () => {
    const original = window.fetch;
    const signals: (AbortSignal | null | undefined)[] = [];
    window.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      signals.push(init?.signal);
      return new Promise<Response>(resolve => setTimeout(() => resolve(response('<p>Loaded</p>')), 20));
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraInclude>(html`<lr-include without-cache src="https://example.test/reconnect.html"></lr-include>`);
      await waitUntil(() => el.textContent?.includes('Loaded'));
      const parent = el.parentElement!;
      el.remove();
      await aTimeout(0);
      el.replaceChildren();
      signals.length = 0;
      parent.append(el);
      await el.reload();
      expect(el.textContent).to.contain('Loaded');
      await aTimeout(60);
      expect(signals.length).to.equal(1);
      expect(signals[0]?.aborted ?? false).to.equal(false);
    } finally { window.fetch = original; }
  });

  it('refuses an SVG expansion that only fragment extraction or id rebasing would render', async () => {
    let patterns = '<pattern id="p0"><rect/></pattern>';
    for (let level = 1; level <= 5; level++) patterns += `<pattern id="p${level}">${`<rect fill="url(#p${level - 1})"/>`.repeat(10)}</pattern>`;
    const pages = {
      // The fragment is the <defs> itself: unwrapping it lifts the inner drawing out of <defs>.
      'defs.html': `<svg><defs id="x"><svg><defs>${patterns}</defs><rect fill="url(#p5)"/></svg></defs></svg>`,
      // Rebasing drops the unresolvable href, leaving xlink:href to reach the bomb.
      'href.html': `<div id="x"><svg><defs>${patterns}<pattern id="wrap" href="#missing" xlink:href="#p5"/></defs><rect fill="url(#wrap)"/></svg></div>`,
    };
    const original = window.fetch;
    window.fetch = ((input: RequestInfo | URL) => Promise.resolve(response(pages[String(input).split('/').pop() as keyof typeof pages]))) as typeof window.fetch;
    const root = await fixture<HTMLDivElement>(html`<div hidden><div id="same-page-bomb"></div></div>`);
    root.querySelector('#same-page-bomb')!.innerHTML = pages['href.html'];
    try {
      const same = root.ownerDocument.createElement('lr-include') as LyraInclude;
      root.append(same);
      const refused = oneEvent(same, 'lr-include-error');
      same.src = '#same-page-bomb';
      expect((await refused).detail.reason, 'same page').to.equal('resource-too-large');
      for (const page of Object.keys(pages)) {
        const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
        const failed = oneEvent(el, 'lr-include-error');
        el.src = `https://example.test/${page}#x`;
        expect((await failed).detail.reason, page).to.equal('resource-too-large');
        expect(el.querySelector('svg') === null, page).to.equal(true);
      }
    } finally { window.fetch = original; }
  });});
