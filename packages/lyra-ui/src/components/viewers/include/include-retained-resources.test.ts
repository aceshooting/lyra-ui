import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-include.js';
import type { LyraInclude } from '../../lr-include.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import { __clearIncludeResourceCacheForTesting } from './include-resource.js';
import { response, abortError } from '../../../../test/include-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-include', 'cache');

describe('lr-include', () => {

  afterEach(() => {
    __setDompurifyImporterForTesting();
    __clearIncludeResourceCacheForTesting();
  });

  it('isolates retained remote work by owner realm and uses owner URL, fetch, and cancellation', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const base = frameDocument.createElement('base');
    base.href = 'https://realm-cache.example/base/';
    frameDocument.head.append(base);
    const ParentAbortController = window.AbortController;
    const OwnerAbortController = frameWindow.AbortController;
    const ParentURL = window.URL;
    const OwnerURL = frameWindow.URL;
    const originalParentFetch = window.fetch;
    const originalOwnerFetch = frameWindow.fetch;
    let parentControllers = 0;
    let ownerControllers = 0;
    let parentUrlCreations = 0;
    let ownerUrlCreations = 0;
    let parentFetches = 0;
    let ownerFetches = 0;

    class ParentTrackedAbortController extends ParentAbortController {
      constructor() {
        super();
        parentControllers++;
      }
    }
    class OwnerTrackedAbortController extends OwnerAbortController {
      constructor() {
        super();
        ownerControllers++;
      }
    }
    class ParentTrackedURL extends ParentURL {
      constructor(url: string | URL, baseUrl?: string | URL) {
        super(url, baseUrl);
        parentUrlCreations++;
      }
    }
    class OwnerTrackedURL extends OwnerURL {
      constructor(url: string | URL, baseUrl?: string | URL) {
        super(url, baseUrl);
        ownerUrlCreations++;
      }
    }

    window.AbortController = ParentTrackedAbortController;
    frameWindow.AbortController = OwnerTrackedAbortController;
    window.URL = ParentTrackedURL;
    frameWindow.URL = OwnerTrackedURL;
    window.fetch = (() => {
      parentFetches++;
      return Promise.resolve(response('<p>Parent realm</p>'));
    }) as typeof fetch;
    frameWindow.fetch = (() => {
      ownerFetches++;
      return Promise.resolve(response('<p>Owner realm</p>'));
    }) as typeof fetch;

    let ownerElement: LyraInclude | undefined;
    try {
      const parentElement = await fixture<LyraInclude>(html`
        <lr-include src="https://realm-cache.example/base/shared.html"></lr-include>
      `);
      await waitUntil(() => parentElement.textContent === 'Parent realm');
      const parentUrlsAfterParentLoad = parentUrlCreations;

      ownerElement = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      frameDocument.body.append(frameDocument.adoptNode(ownerElement));
      const loaded = oneEvent(ownerElement, 'lr-load');
      ownerElement.src = 'shared.html';
      await loaded;

      expect(ownerElement.textContent).to.equal('Owner realm');
      expect(parentFetches).to.equal(1);
      expect(ownerFetches).to.equal(1);
      expect(parentControllers).to.equal(1);
      expect(ownerControllers).to.equal(1);
      expect(parentUrlCreations, 'owner resolution must not fall back to ambient URL').to.equal(
        parentUrlsAfterParentLoad,
      );
      expect(ownerUrlCreations).to.be.greaterThan(0);
    } finally {
      ownerElement?.remove();
      window.AbortController = ParentAbortController;
      frameWindow.AbortController = OwnerAbortController;
      window.URL = ParentURL;
      frameWindow.URL = OwnerURL;
      window.fetch = originalParentFetch;
      frameWindow.fetch = originalOwnerFetch;
      iframe.remove();
    }
  });

  it('deduplicates sanitized requests and keeps shared work alive for a connected subscriber', async () => {
    const original = window.fetch;
    let calls = 0;
    let signal: AbortSignal | null | undefined;
    let resolveFetch!: (value: Response) => void;
    window.fetch = ((_url: string, init?: RequestInit) => {
      calls += 1;
      signal = init?.signal;
      return new Promise<Response>((resolve, reject) => {
        resolveFetch = resolve;
        init?.signal?.addEventListener('abort', () => reject(abortError()));
      });
    }) as typeof window.fetch;
    try {
      const first = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      const second = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      first.src = 'https://example.test/shared-fragment.html';
      second.src = 'https://example.test/shared-fragment.html';
      await waitUntil(() => calls === 1);
      first.remove();
      expect(signal?.aborted).to.equal(false);

      const loaded = oneEvent(second, 'lr-load');
      resolveFetch(response('<p>Shared</p>'));
      await loaded;
      expect(second.textContent).to.equal('Shared');
      expect(calls).to.equal(1);
    } finally {
      window.fetch = original;
    }
  });

  it('retains successful sanitized resources, supports cache opt-out, and reloads explicitly', async () => {
    const original = window.fetch;
    let calls = 0;
    window.fetch = (() => Promise.resolve(response(`<p>Call ${++calls}</p>`))) as typeof window.fetch;
    try {
      const first = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      const firstLoaded = oneEvent(first, 'lr-load');
      first.src = 'https://example.test/cached-fragment.html';
      await firstLoaded;

      const retained = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
      const retainedLoaded = oneEvent(retained, 'lr-load');
      retained.src = 'https://example.test/cached-fragment.html';
      await retainedLoaded;
      expect(calls).to.equal(1);
      expect(retained.textContent).to.equal('Call 1');

      const noStore = await fixture<LyraInclude>(html`<lr-include without-cache></lr-include>`);
      expect(noStore.withoutCache).to.equal(true);
      const noStoreLoaded = oneEvent(noStore, 'lr-load');
      noStore.src = 'https://example.test/cached-fragment.html';
      await noStoreLoaded;
      expect(calls).to.equal(2);
      expect(noStore.textContent).to.equal('Call 2');

      await retained.reload();
      expect(calls).to.equal(3);
      expect(retained.textContent).to.equal('Call 3');
    } finally {
      window.fetch = original;
    }
  });

  it('defaults without-cache to false, so matching includes share one fetch (unset regression)', async () => {
    const el = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
    expect(el.withoutCache).to.equal(false);
    expect(el.hasAttribute('without-cache')).to.equal(false);
  });

  describe('retired cache alias', () => {

    async function fetchCountFor(template: ReturnType<typeof html>): Promise<{ calls: number; el: LyraInclude }> {
      const original = window.fetch;
      let calls = 0;
      window.fetch = (() => Promise.resolve(response(`<p>Call ${++calls}</p>`))) as typeof window.fetch;
      try {
        const primer = await fixture<LyraInclude>(html`<lr-include></lr-include>`);
        const primed = oneEvent(primer, 'lr-load');
        primer.src = 'https://example.test/alias-fragment.html';
        await primed;
        const el = await fixture<LyraInclude>(template);
        const loaded = oneEvent(el, 'lr-load');
        el.src = 'https://example.test/alias-fragment.html';
        await loaded;
        return { calls, el };
      } finally {
        window.fetch = original;
      }
    }

    it('ignores the retired attribute and property while without-cache still bypasses shared resources', async () => {
      __clearIncludeResourceCacheForTesting();
      const legacy = await fetchCountFor(html`<lr-include cache="false"></lr-include>`);
      expect(legacy.calls).to.equal(1);
      expect(legacy.el.withoutCache).to.equal(false);
      Reflect.set(legacy.el, 'cache', false);
      await legacy.el.updateComplete;
      expect(legacy.el.withoutCache).to.equal(false);

      __clearIncludeResourceCacheForTesting();
      const canonical = await fetchCountFor(html`<lr-include without-cache></lr-include>`);
      expect(canonical.calls).to.equal(2);
      expect(canonical.el.withoutCache).to.equal(true);
    });
  });});
