import { twoFrames } from '../../../../test/frames.js';
import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-geojson-viewer.js';
import '../../../translations/ar/viewers.js';
import '../../../translations/ar/media.js';
import '../../../translations/ar/shared.js';
import { LyraGeoJsonViewer } from './geojson-viewer.class.js';
import { DEFAULT_MAX_RESOURCE_BYTES } from '../../../internal/resource-loader.js';
import { nothing } from 'lit';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { GEOJSON_URL, FEATURE_COLLECTION, OriginalIntersectionObserver, TestIntersectionObserver, stubFetch } from '../../../../test/geojson-view-fixtures.js';

beforeEach(() => {
  (
    window as unknown as { IntersectionObserver: typeof IntersectionObserver }
  ).IntersectionObserver =
    TestIntersectionObserver as unknown as typeof IntersectionObserver;
});

afterEach(() => {
  (
    window as unknown as { IntersectionObserver: typeof IntersectionObserver }
  ).IntersectionObserver = OriginalIntersectionObserver;
});

describe('fetch lifecycle edge cases', () => {
  it('shows a URL-not-allowed error without fetching and emits exactly one render error', async () => {
    const original = (globalThis as { fetch: typeof fetch }).fetch;
    let fetchCalled = false;
    (globalThis as { fetch: typeof fetch }).fetch = ((..._args: unknown[]) => {
      fetchCalled = true;
      return Promise.reject(
        new Error('fetch must not be called for a disallowed URL scheme')
      );
    }) as typeof fetch;
    try {
      const el = (await fixture(
        html`<lr-geojson-viewer></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      let renderErrorCount = 0;
      el.addEventListener('lr-render-error', () => {
        renderErrorCount++;
      });
      const event = oneEvent(el, 'lr-render-error');
      el.src = 'javascript:alert(1)';
      await event;
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="error"]') != null,
        'the disallowed URL never produced an error state'
      );
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal('Document URL is not allowed.');
      expect(
        fetchCalled,
        'fetch must never be invoked for a rejected URL'
      ).to.equal(false);
      expect(renderErrorCount).to.equal(1);
    } finally {
      (globalThis as { fetch: typeof fetch }).fetch = original;
    }
  });

  it('retains an already-loaded source after reconnecting', async () => {
    const original = (globalThis as { fetch: typeof fetch }).fetch;
    let calls = 0;
    (globalThis as { fetch: typeof fetch }).fetch = (() => {
      calls++;
      return Promise.resolve(
        new Response(JSON.stringify(FEATURE_COLLECTION), { status: 200 })
      );
    }) as typeof fetch;
    try {
      const el = (await fixture(
        html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      await waitUntil(
        () =>
          calls === 1 &&
          el.shadowRoot!.querySelector('[part="status"]') !== null,
        'initial load failed',
        { timeout: 2000 }
      );
      const parent = el.parentElement!;
      el.remove();
      parent.append(el);
      await el.updateComplete; await twoFrames();
      expect(calls).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="status"]') !== null).to.equal(true);
    } finally {
      (globalThis as { fetch: typeof fetch }).fetch = original;
    }
  });

  it('retargets the shared announcement live regions to the new owner document via adoptedCallback', async () => {
    // Deliberately never sets `src`: rendering the loaded/loading state would materialize a fresh
    // child custom element (lr-skeleton/lr-map/lr-json-viewer) inside the iframe's document, and
    // Lit's constructed stylesheets -- already created in the main test document by earlier tests
    // in this file -- cannot be adopted into a shadow root belonging to a different document (a
    // platform restriction this codebase's own tests work around the same way elsewhere, e.g.
    // page-rail.test.ts and flow-canvas.test.ts). The announcement sink itself is plain,
    // non-custom-element DOM mounted eagerly on connect (see internal/announcer.ts), so it is
    // enough to observe cross-document adoption without ever touching `src`.
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    try {
      const el = (await fixture(
        html`<lr-geojson-viewer></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      expect(
        iframe.contentDocument!.querySelectorAll(
          `[${ANNOUNCEMENT_SINK_ATTRIBUTE}]`
        ).length
      ).to.equal(0);

      iframe.contentDocument!.adoptNode(el);
      iframe.contentDocument!.body.appendChild(el);
      await el.updateComplete;

      expect(el.ownerDocument === iframe.contentDocument).to.equal(true);
      expect(el.isConnected).to.equal(true);
      expect(
        iframe.contentDocument!.querySelectorAll(
          `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
        ).length
      ).to.equal(1);
      expect(
        iframe.contentDocument!.querySelectorAll(
          `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`
        ).length
      ).to.equal(1);
    } finally {
      iframe.remove();
    }
  });

  it('shows the generic invalid-GeoJSON error and fires lr-render-error for a non-2xx fetch response', async () => {
    stubFetch(FEATURE_COLLECTION, false);
    // The non-2xx path throws immediately after the fetch settles (no readResponseText/JSON.parse
    // await chain in between), so the event listener must be attached before `src` is set -- setting
    // it as part of the fixture template risks the event firing before oneEvent() can attach.
    const el = (await fixture(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    el.src = GEOJSON_URL;
    const event = (await eventPromise) as CustomEvent<{ error: unknown }>;
    expect(event.detail.error).to.be.instanceOf(Error);
    expect((event.detail.error as Error).message).to.include('500');
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="error"]')!.textContent
    ).to.equal('This file is not valid GeoJSON.');
  });

  it('reports a resource-too-large error for an oversized response instead of the generic invalid-GeoJSON error', async () => {
    const original = (globalThis as { fetch: typeof fetch }).fetch;
    (globalThis as { fetch: typeof fetch }).fetch = (() =>
      Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)),
        headers: {
          get: (name: string) =>
            name.toLowerCase() === 'content-length'
              ? String(DEFAULT_MAX_RESOURCE_BYTES + 1)
              : null,
        },
      } as unknown as Response)) as typeof fetch;
    try {
      // Same ordering concern as the non-2xx test above: the content-length check throws right
      // after the fetch settles, so attach the listener before triggering the load.
      const el = (await fixture(
        html`<lr-geojson-viewer></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      const eventPromise = oneEvent(el, 'lr-render-error');
      el.src = GEOJSON_URL;
      await eventPromise;
      await el.updateComplete;
      expect(
        el.shadowRoot!.querySelector('[part="error"]')!.textContent
      ).to.equal('This document is too large to preview.');
    } finally {
      (globalThis as { fetch: typeof fetch }).fetch = original;
    }
  });

  it('drops an aborted in-flight fetch without surfacing an error, once a newer src supersedes it', async () => {
    const original = (globalThis as { fetch: typeof fetch }).fetch;
    const signals: (AbortSignal | undefined)[] = [];
    (globalThis as { fetch: typeof fetch }).fetch = ((
      _url: string,
      init?: RequestInit
    ) => {
      signals.push(init?.signal ?? undefined);
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('The operation was aborted.');
          error.name = 'AbortError';
          reject(error);
        });
      });
    }) as typeof fetch;
    try {
      const el = (await fixture(
        html`<lr-geojson-viewer
          src="https://example.test/first.geojson"
        ></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      await waitUntil(
        () => signals.length === 1,
        'the first fetch never started'
      );
      let renderErrorFired = false;
      el.addEventListener('lr-render-error', () => {
        renderErrorFired = true;
      });
      el.src = 'https://example.test/second.geojson'; // aborts the first fetch via beginAbortableLoad()
      await waitUntil(
        () => signals[0]?.aborted === true,
        'the first request should have been aborted'
      );
      await twoFrames();
      expect(
        renderErrorFired,
        'an aborted load must not surface as a render error'
      ).to.equal(false);
      expect(
        el.shadowRoot!.querySelector('[part="error"]') === null,
        'an aborted load must not render an error region'
      ).to.be.true;
    } finally {
      (globalThis as { fetch: typeof fetch }).fetch = original;
    }
  });

  it('ignores a stale successful response once a newer src has superseded it (fetch-completion generation guard)', async () => {
    const original = (globalThis as { fetch: typeof fetch }).fetch;
    const resolvers: Array<(response: Response) => void> = [];
    (globalThis as { fetch: typeof fetch }).fetch = ((..._args: unknown[]) =>
      new Promise<Response>((resolve) => {
        resolvers.push(resolve);
      })) as typeof fetch;
    try {
      const el = (await fixture(
        html`<lr-geojson-viewer
          src="https://example.test/stale.geojson"
        ></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      await waitUntil(
        () => resolvers.length === 1,
        'the first fetch never started'
      );
      el.src = 'https://example.test/fresh.geojson';
      await waitUntil(
        () => resolvers.length === 2,
        'the second fetch never started'
      );
      // Resolve the newer (second) request first and let it fully settle into the loaded state.
      resolvers[1]!(
        new Response(JSON.stringify(FEATURE_COLLECTION), { status: 200 })
      );
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="status"]') != null,
        'the newer request never reached the loaded state',
        { timeout: 2000 }
      );
      const statusBefore =
        el.shadowRoot!.querySelector('[part="status"]')!.textContent;
      // Now resolve the stale (first, superseded) request; its captured generation no longer
      // matches, so it must be dropped instead of overwriting the newer loaded state.
      resolvers[0]!(
        new Response(JSON.stringify({ not: 'geojson' }), { status: 200 })
      );
      await twoFrames();
      expect(
        el.shadowRoot!.querySelector('[part="error"]') === null,
        'the stale response must not overwrite the newer loaded state with an error'
      ).to.be.true;
      expect(
        el.shadowRoot!.querySelector('[part="status"]')!.textContent
      ).to.equal(statusBefore);
    } finally {
      (globalThis as { fetch: typeof fetch }).fetch = original;
    }
  });

  it('drops an in-flight load that disconnects while the response body is still being read, without corrupting state once the read settles', async () => {
    const original = (globalThis as { fetch: typeof fetch }).fetch;
    let resolveArrayBuffer: ((buffer: ArrayBuffer) => void) | undefined;
    (globalThis as { fetch: typeof fetch }).fetch = (() =>
      Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: { get: () => null },
        body: undefined,
        arrayBuffer: () =>
          new Promise<ArrayBuffer>((resolve) => {
            resolveArrayBuffer = resolve;
          }),
      } as unknown as Response)) as typeof fetch;
    try {
      const el = (await fixture(
        html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
      )) as LyraGeoJsonViewer;
      await waitUntil(
        () => resolveArrayBuffer !== undefined,
        'the response body read never started'
      );
      // Disconnect while the body-read promise is still pending, then let it resolve afterward --
      // the generation/isConnected guard right after readResponseText() must drop this continuation
      // instead of resurrecting a 'loaded' state on a component disconnectedCallback already reset.
      const parent = el.parentElement!;
      el.remove();
      resolveArrayBuffer!(
        new TextEncoder().encode(JSON.stringify(FEATURE_COLLECTION)).buffer
      );
      await twoFrames();
      expect(
        (el as unknown as { loadState: { kind: string } }).loadState.kind
      ).to.equal('idle');
      expect(
        el.shadowRoot!.querySelectorAll('[part="status"]').length
      ).to.equal(0);
      parent.append(el);
    } finally {
      (globalThis as { fetch: typeof fetch }).fetch = original;
    }
  });

  it('omits the fetch AbortSignal when AbortController is unavailable in the environment', async () => {
    const originalAbortController = (
      globalThis as { AbortController?: typeof AbortController }
    ).AbortController;
    const originalFetch = (globalThis as { fetch: typeof fetch }).fetch;
    let fetchCalled = false;
    let observedSignal: AbortSignal | undefined;
    (globalThis as { fetch: typeof fetch }).fetch = ((
      _url: string,
      init?: RequestInit
    ) => {
      fetchCalled = true;
      observedSignal = init?.signal ?? undefined;
      return new Promise<Response>(() => {}); // the assertion only needs the call shape, not the resolution
    }) as typeof fetch;
    (
      globalThis as { AbortController?: typeof AbortController }
    ).AbortController = undefined;
    try {
      await fixture(
        html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
      );
      await waitUntil(() => fetchCalled, 'fetch was never called');
      expect(observedSignal).to.equal(undefined);
    } finally {
      (globalThis as { fetch: typeof fetch }).fetch = originalFetch;
      (
        globalThis as { AbortController?: typeof AbortController }
      ).AbortController = originalAbortController;
    }
  });
});

// -- Failure-state styling --------------------------------------------------

describe('failure-state styling', () => {
  // Read back the *rendered* colour rather than the stylesheet source: a rule that never matches
  // reads identically to a working one from the source side, and inherited body text is exactly
  // what an unstyled [part='error'] silently falls back to.
  function resolveDeclaration(
    root: ShadowRoot,
    declaration: string,
    property: string
  ): string {
    const probe = document.createElement('span');
    probe.setAttribute('style', declaration);
    root.appendChild(probe);
    const value = getComputedStyle(probe).getPropertyValue(property);
    probe.remove();
    return value;
  }

  it('paints [part="error"] in the danger tone every sibling document viewer uses', async () => {
    stubFetch({ not: 'geojson' });
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await oneEvent(el, 'lr-render-error');
    await el.updateComplete;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    const root = el.shadowRoot!;

    expect(getComputedStyle(error).color).to.equal(
      resolveDeclaration(root, 'color: var(--lr-color-danger)', 'color')
    );
    // ...and specifically NOT the ordinary inherited body text colour, which is what a viewer with
    // no [part='error'] rule of its own renders in.
    expect(getComputedStyle(error).color).to.not.equal(
      resolveDeclaration(root, 'color: var(--lr-color-text)', 'color')
    );
  });

  it('distinguishes the missing-peer callout from ordinary metadata text', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    (
      el as unknown as { forceMissingMaplibreForTesting: boolean }
    ).forceMissingMaplibreForTesting = true;
    el.src = GEOJSON_URL;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="missing-library"]') !== null
    );
    const callout = el.shadowRoot!.querySelector(
      '[part="missing-library"]'
    ) as HTMLElement;
    const metadata = el.shadowRoot!.querySelector(
      '[part="metadata"]'
    ) as HTMLElement;

    expect(getComputedStyle(callout).color).to.equal(
      resolveDeclaration(
        el.shadowRoot!,
        'color: var(--lr-color-warning)',
        'color'
      )
    );
    expect(getComputedStyle(callout).color).to.not.equal(
      getComputedStyle(metadata).color
    );
  });

  it('gives [part="status"] the quiet metadata tone rather than plain body text', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="status"]') != null,
      'geojson-view never loaded',
      { timeout: 2000 }
    );
    const status = el.shadowRoot!.querySelector(
      '[part="status"]'
    ) as HTMLElement;
    expect(getComputedStyle(status).color).to.equal(
      resolveDeclaration(
        el.shadowRoot!,
        'color: var(--lr-color-text-quiet)',
        'color'
      )
    );
  });
});

// -- Document-renderer registry entry ---------------------------------------

it('registers a application/geo+json renderer whose matches() and render() behave as declared', async () => {
  const { getDefaultDocumentRendererRegistry, loadDocumentRenderer: load } = await import(
    '../document-viewer/registry.js'
  );
  const def = getDefaultDocumentRendererRegistry().get('application/geo+json');
  expect(def, 'importing the module registers the renderer').to.exist;
  expect(
    def!.matches!({
      name: 'Region.GEOJSON',
      mimeType: 'application/geo+json',
      src: 'https://example.test/f',
    }),
    'Region.GEOJSON'
  ).to.be.true;
  expect(
    def!.matches!({
      name: 'region.json',
      mimeType: 'application/json',
      src: 'https://example.test/f',
    }),
    'region.json'
  ).to.be.false;
  expect(
    def!.capabilities,
    'capabilities are declared for host feature-detection'
  ).to.exist;

  const loaded = await load(def!);
  const host = (await fixture(
    html`<div>
      ${'render' in loaded ? loaded.render!({
        name: 'Region.GEOJSON',
        mimeType: 'application/geo+json',
        src: 'https://example.test/f',
      }) : nothing}
    </div>`
  )) as HTMLElement;
  expect(
    host.querySelector('lr-geojson-viewer'),
    'render() produces the canonical viewer element'
  ).to.exist;
});

it('keeps GeoJSON metadata left-to-right under RTL', async () => {
  stubFetch({ type: 'Feature', geometry: { type: 'Point', coordinates: [10, 20] }, properties: { name: 'منطقة' } });
  const host = await fixture<HTMLElement>(html`<div dir="rtl" style="inline-size: 480px"><lr-geojson-viewer></lr-geojson-viewer></div>`);
  const el = host.querySelector('lr-geojson-viewer') as LyraGeoJsonViewer;
  (el as unknown as { forceMissingMaplibreForTesting: boolean }).forceMissingMaplibreForTesting = true;
  el.src = GEOJSON_URL;
  await waitUntil(() => el.shadowRoot!.querySelector('[part="metadata"]') !== null);
  const metadata = el.shadowRoot!.querySelector<HTMLElement>('[part="metadata"]')!;
  expect(getComputedStyle(metadata).direction).to.equal('ltr');
  expect(getComputedStyle(metadata).unicodeBidi).to.equal('isolate');
});

for (const stage of ['peer load', 'fallback import'] as const) {
  it(`settles nothing after a disconnect during the ${stage} and reloads on reconnection`, async () => {
    const originalFetch = globalThis.fetch;
    stubFetch(FEATURE_COLLECTION);
    try {
      const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
      const parent = el.parentNode!;
      let detached = false;
      // The peer probe is read once per load; detaching there (or one microtask later, ahead of the
      // fallback module import) retires the load at the matching continuation.
      Object.defineProperty(el, 'forceMissingMaplibreForTesting', { configurable: true, get() {
        if (!detached) {
          detached = true;
          if (stage === 'peer load') el.remove(); else queueMicrotask(() => el.remove());
        }
        return true;
      } });
      const reports: string[] = [];
      el.addEventListener('lr-render-error', () => reports.push('error'));
      el.addEventListener('lr-viewer-diagnostic', () => reports.push('diagnostic'));
      el.src = GEOJSON_URL;
      await waitUntil(() => detached && !el.isConnected, 'the load reached its peer probe');
      await aTimeout(20);
      expect(reports).to.deep.equal([]);
      expect(el.shadowRoot!.querySelector('lr-json-viewer') === null).to.equal(true);
      const event = oneEvent(el, 'lr-viewer-diagnostic');
      parent.appendChild(el);
      await event;
      await waitUntil(() => el.shadowRoot!.querySelector('lr-json-viewer') !== null);
      expect(reports).to.deep.equal(['diagnostic']);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
}
