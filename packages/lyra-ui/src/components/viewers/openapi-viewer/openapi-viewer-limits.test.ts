import { openedUrls } from '../../../../test/viewer-link-opens.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer } from '../../lr-openapi-viewer.js';
import { stubFetch } from '../../../../test/xml-viewer-fixtures.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { setOpenapiLazyBridgeLoadersForTest } from './openapi-lazy-bridges.js';
import { resolveOperationDetail } from './openapi-operation.js';
import { readReference } from './openapi-reference.js';

const books = { openapi: '3.1.0', paths: { '/books': { get: {} } } };

function generatedReference() {
  const schemas = Object.fromEntries(Array.from({ length: 1511 }, (_, model) => ['Model' + model, {
    type: 'object',
    title: 'Model ' + model,
    properties: Object.fromEntries(Array.from({ length: 58 }, (_, index) => ['field' + index, {
      type: 'string', title: 'Library catalogue record field ' + index + ' of ' + model,
    }])),
  }]));
  const paths = Object.fromEntries(Array.from({ length: 818 }, (_, index) => ['/books/' + index, {
    get: { responses: { '200': { content: { 'application/json': {
      schema: { $ref: '#/components/schemas/Model1510' },
    } } } } },
  }]));
  return { openapi: '3.1.0', paths, components: { schemas } };
}

describe('OpenAPI source limits', () => {
  it('opens the last operation and schema of a large generated reference inline and by URL', async function () {
    this.timeout(30000);
    const spec = generatedReference();
    const blob = new Blob([JSON.stringify(spec)], { type: 'application/json' });
    expect(blob.size).to.be.within(7_000_000, 7_600_000);
    const src = URL.createObjectURL(blob);
    try {
      const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec} src=${src}></lr-openapi-viewer>`);
      const root = host.shadowRoot!;
      spec.components.schemas['Model1510']!.title = 'Later mutation';
      const check = async () => {
        const buttons = root.querySelectorAll('button');
        expect(buttons.length).to.equal(818);
        expect(root.querySelectorAll('lr-json-schema-viewer').length).to.equal(0);
        buttons[817]!.click();
        await host.updateComplete;
        expect(root.querySelector('lr-json-schema-viewer')?.schema?.title).to.equal('Model 1510');
      };
      await check();
      host.spec = undefined;
      await host.updateComplete;
      await waitUntil(() => !root.querySelector('[aria-busy="true"]'), undefined, { timeout: 15000 });
      await check();
    } finally { URL.revokeObjectURL(src); }
  });

  it('rejects excessive containers, sparse array allocations and depth independently', () => {
    const overNodes = Array.from({ length: 3 }, () => Array.from({ length: 50_000 }, () => ({})));
    const sparse = Array.from({ length: 13 }, () => new Array<unknown>(50_000));
    let deep: unknown = {};
    for (let i = 0; i < 100; i++) deep = { deep };
    for (const extra of [overNodes, sparse, deep]) {
      expect(() => readReference({ ...books, extra })).to.throw(RangeError);
    }
  });

  it('distinguishes size from invalid input once per assignment and never reads getters', async () => {
    const reasons: string[] = [];
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer
      @lr-error=${(event: CustomEvent) => reasons.push(event.detail.reason)}
      .spec=${{ ...books, extra: new Array<unknown>(50_001) }}></lr-openapi-viewer>`);
    const error = () => host.shadowRoot!.querySelector('[part="error"]')?.textContent;
    expect(error()).to.equal('This document is too large to preview.');
    host.strings = { documentPreviewResourceTooLarge: 'Large reference', documentPreviewFailedToLoad: 'Invalid reference' };
    await host.updateComplete;
    expect(error()).to.equal('Large reference');
    host.spec = { ...books, paths: { ['/' + 'a'.repeat(4096)]: { get: {} } } };
    await host.updateComplete;
    expect(sinkTexts('assertive')).to.include('Large reference');
    let reads = 0;
    host.spec = { ...books, components: { get schemas() { reads++; return {}; } } };
    await host.updateComplete;
    expect(reads).to.equal(0);
    expect(error()).to.equal('Invalid reference');
    expect(reasons).to.deep.equal(['size-limit', 'size-limit', 'load-error']);
  });

  it('names what was cut: a text or nested fields are not items', async () => {
    let deep: Record<string, unknown> = { type: 'string' };
    for (let level = 0; level < 40; level++) deep = { type: 'object', properties: { next: deep } };
    const spec = { openapi: '3.1.0', paths: { '/books': { get: {
      description: 'a'.repeat(9_000),
      responses: { '200': { description: 'OK', content: { 'application/json': { schema: deep, example: 'b'.repeat(9_000) } } } },
    } } } };
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
    host.shadowRoot!.querySelector('button')!.click();
    const limits = () => [...host.shadowRoot!.querySelectorAll('[part="limit"]')].map(node => node.textContent);
    await waitUntil(() => limits().length > 0);
    expect(limits()).to.include('Truncated');
    expect(limits()).to.include('Additional nested fields were omitted.');
    expect(limits().filter(text => text!.includes('items'))).to.deep.equal([]);
  });

  it('ignores a late response from a superseded byte budget', async () => {
    let finish!: (value: Response) => void;
    let first: AbortSignal | undefined;
    const pending = new Promise<Response>(resolve => { finish = resolve; });
    const restore = stubFetch((_, init) => {
      if (first) return Promise.resolve(new Response(JSON.stringify(books)));
      first = init?.signal ?? undefined;
      return pending;
    });
    try {
      const errors: string[] = [];
      const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer src="/reference.json" max-bytes="1"
        @lr-error=${(event: CustomEvent) => errors.push(event.detail.reason)}></lr-openapi-viewer>`);
      await waitUntil(() => !!first);
      host.maxBytes = 1024;
      const root = host.shadowRoot!;
      await waitUntil(() => !!root.querySelector('button'));
      expect(first?.aborted).to.equal(true);
      const late = new Response('x'.repeat(2048));
      finish(late);
      await waitUntil(() => late.bodyUsed);
      await host.updateComplete;
      expect(errors).to.deep.equal([]);
      expect(root.querySelectorAll('button').length).to.equal(1);
    } finally { restore(); }
  });

  it('reloads a URL when its byte budget changes, leaving inline references alone', async () => {
    const json = JSON.stringify({ ...books, info: { title: 'Résumé 📘' } });
    const bytes = new TextEncoder().encode(json).length;
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer max-bytes="1" .spec=${books}
      src=${'data:application/json,' + encodeURIComponent(json)}></lr-openapi-viewer>`);
    const root = host.shadowRoot!;
    root.querySelector('button')!.click();
    host.maxBytes = bytes - 1;
    await host.updateComplete;
    expect(root.querySelector('button')?.getAttribute('aria-expanded')).to.equal('true');
    const events: CustomEvent[] = [];
    host.addEventListener('lr-error', event => events.push(event));
    host.spec = undefined;
    await waitUntil(() => events.length === 1);
    expect(events[0]!.detail).to.deep.equal({ reason: 'size-limit' });
    expect(events[0]!.composed && events[0]!.bubbles && !events[0]!.cancelable).to.equal(true);
    expect(root.querySelector('[part="error"]')?.textContent).to.equal('This document is too large to preview.');
    host.maxBytes = bytes;
    await waitUntil(() => !!root.querySelector('button'));
    host.setAttribute('max-bytes', '');
    await host.updateComplete;
    expect(host.maxBytes).to.equal(25 * 1024 * 1024);
    host.src = 'data:application/json,invalid';
    await waitUntil(() => events.length === 2);
    expect(events[1]!.detail).to.deep.equal({ reason: 'load-error' });
  });

  it('disables markdown images and routes links through links policy and cancelable lr-link-activate on both markdown sites', async () => {
    const mdSpec = {
      openapi: '3.1.0',
      info: {
        title: 'API',
        description: '![Overview Beacon](https://tracker.example/info.png) [Overview Docs](https://example.test/info)',
      },
      paths: {
        '/items': {
          get: {
            description: '![Op Beacon](https://tracker.example/op.png) [Op Docs](https://example.test/op)',
          },
        },
      },
    };
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${mdSpec}></lr-openapi-viewer>`);
    await waitUntil(() => customElements.get('lr-markdown-core') !== undefined);
    const root = host.shadowRoot!;
    root.querySelector<HTMLButtonElement>('[data-operation="GET /items"] button')!.click();
    await host.updateComplete;
    const views = [...root.querySelectorAll<HTMLElement & { withoutImages: boolean; updateComplete: Promise<boolean> }>('lr-markdown-core')];
    expect(views.length).to.equal(2);
    for (const view of views) {
      await view.updateComplete;
      await waitUntil(() => view.shadowRoot?.querySelector('a') !== null);
      expect(view.withoutImages).to.equal(true);
      expect(view.shadowRoot!.querySelector('img') === null).to.equal(true);
      const link = view.shadowRoot!.querySelector('a')!;
      await waitUntil(() => !link.hasAttribute('href') && link.getAttribute('role') === 'link');
    }

    const activated: string[] = [];
    host.addEventListener('lr-link-activate', (event) => {
      activated.push((event as CustomEvent<{ href: string }>).detail.href);
    });
    for (const view of views) {
      view.shadowRoot!.querySelector<HTMLElement>('a')!.click();
    }
    expect(activated).to.deep.equal(['https://example.test/info', 'https://example.test/op']);

    host.links = 'off';
    await host.updateComplete;
    for (const view of views) {
      const link = view.shadowRoot!.querySelector<HTMLElement>('a')!;
      await waitUntil(() => !link.hasAttribute('role'));
      link.click();
    }
    expect(activated.length).to.equal(2);

    const info = views[0]!.shadowRoot!.querySelector<HTMLElement>('a')!;
    // A source assigned by a listener retires the link at once, before the next update.
    expect(openedUrls(host, info)).to.deep.equal(['https://example.test/info']);
    expect(openedUrls(host, info, () => { host.spec = { ...mdSpec }; })).to.deep.equal([]);
  });

  it('surfaces localized truncation notices when document or operation caps are hit and uses owner-window timers for streaming execution', async () => {
    const manyParams = Array.from({ length: 70 }, (_, i) => ({ name: `p${i}`, in: 'query', schema: { type: 'string' } }));
    const manyResponses = Object.fromEntries(Array.from({ length: 35 }, (_, i) => [String(200 + i), { description: `R${i}` }]));
    const manySamples = Array.from({ length: 10 }, (_, i) => ({ lang: `lang${i}`, source: `code ${i}` }));
    const cappedSpec = {
      openapi: '3.1.0',
      info: { title: 'Capped', description: 'x'.repeat(8_200) },
      paths: {
        '/capped': {
          get: {
            parameters: manyParams,
            responses: manyResponses,
            'x-codeSamples': manySamples,
          },
        },
      },
    };
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${cappedSpec}></lr-openapi-viewer>`);
    const root = host.shadowRoot!;
    expect(root.querySelector('[part="limit"]') !== null, 'document string truncation notice').to.equal(true);
    root.querySelector<HTMLButtonElement>('[data-operation="GET /capped"] button')!.click();
    await host.updateComplete;
    const notices = [...root.querySelectorAll('[part="limit"]')].map((node) => node.textContent?.trim() ?? '');
    expect(notices.some((text) => text.includes('64')), 'parameters cap notice').to.equal(true);
    expect(notices.some((text) => text.includes('32')), 'responses cap notice').to.equal(true);
    expect(notices.some((text) => text.includes('8')), 'samples cap notice').to.equal(true);

    // Streaming execution timer binds to ownerDocument.defaultView, never ambient window.setTimeout.
    const iframe = document.createElement('iframe');
    const iframeLoaded = new Promise<void>((resolve) => iframe.addEventListener('load', () => resolve(), { once: true }));
    iframe.srcdoc = '<!doctype html><html><body></body></html>';
    document.body.append(iframe);
    await iframeLoaded;
    const ownerDoc = iframe.contentDocument!;
    const ownerWin = iframe.contentWindow!;
    const adopted = document.createElement('lr-openapi-viewer') as LyraOpenapiViewer;
    ownerDoc.adoptNode(adopted);
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    adopted.spec = books;
    adopted.operationFetcher = () => new Response(new ReadableStream({ start(controller) { stream = controller; } }), {
      headers: { 'content-type': 'text/event-stream' },
    });
    ownerDoc.body.append(adopted);
    await adopted.updateComplete;
    adopted.shadowRoot!.querySelector<HTMLButtonElement>('[data-operation="GET /books"] button')!.click();
    await adopted.updateComplete;

    let ownerTimerCalls = 0;
    const origOwnerSetTimeout = ownerWin.setTimeout.bind(ownerWin);
    ownerWin.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
      ownerTimerCalls += 1;
      return origOwnerSetTimeout(handler, timeout, ...args);
    }) as typeof ownerWin.setTimeout;
    try {
      adopted.shadowRoot!.querySelector('form')!.requestSubmit();
      await waitUntil(() => stream !== undefined);
      stream.enqueue(new TextEncoder().encode('data: ping\n\n'));
      await waitUntil(() => ownerTimerCalls > 0, 'OperationExecution must schedule on ownerWindow.setTimeout');
      stream.close();
    } finally {
      ownerWin.setTimeout = origOwnerSetTimeout;
      adopted.remove();
      iframe.remove();
    }
  });

  it('records every operation-detail truncation cap in resolveOperationDetail()', () => {
    const namedExamples = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`ex${i}`, { value: { i } }]));
    const manyMediaTypes = Object.fromEntries(
      Array.from({ length: 13 }, (_, i) => [
        `application/vnd.test.${i}+json`,
        i === 0 ? { schema: { type: 'object' }, examples: namedExamples } : { schema: { type: 'string' } },
      ]),
    );
    const manyHeaders = Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`X-H-${i}`, { schema: { type: 'string' } }]));
    const manyScopes = Array.from({ length: 65 }, (_, i) => `scope:${i}`);
    const manySchemes = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`scheme${i}`, i === 0 ? manyScopes : []]));
    const manyAlternatives = [manySchemes, ...Array.from({ length: 16 }, (_, i) => ({ [`alt${i}`]: [] }))];
    const manySamples = Array.from({ length: 33 }, (_, i) => ({ lang: `lang${i}`, source: `sample ${i}` }));
    const spec = {
      openapi: '3.1.0',
      paths: {
        '/oversized': {
          post: {
            security: manyAlternatives,
            'x-codeSamples': manySamples,
            responses: {
              '200': {
                description: 'OK',
                content: manyMediaTypes,
                headers: manyHeaders,
              },
            },
          },
        },
      },
    };
    const reference = readReference(spec);
    const detail = resolveOperationDetail(reference.doc, reference.operations[0]!);
    const kinds = new Map(detail.truncations.map((entry) => [entry.kind, entry.limit]));
    expect(kinds.get('examples')).to.equal(4);
    expect(kinds.get('media-types')).to.equal(12);
    expect(kinds.get('headers')).to.equal(32);
    expect(kinds.get('security-alternatives')).to.equal(16);
    expect(kinds.get('security-schemes')).to.equal(16);
    expect(kinds.get('security-scopes')).to.equal(64);
    expect(kinds.get('samples')).to.equal(32);
    expect(detail.responses[0]!.content.media.length).to.equal(12);
    expect(detail.responses[0]!.content.headers.length).to.equal(32);
    expect(detail.responses[0]!.content.media[0]!.examples.length).to.equal(4);
    expect(detail.security?.length).to.equal(16);
    expect(detail.security?.[0]?.length).to.equal(16);
    expect(detail.security?.[0]?.[0]?.scopes.length).to.equal(64);
    expect(detail.authoredSamples.length).to.equal(32);
  });

  it('renders both text and item document truncation notices, holds navigation during shadow hydration, and cancels lazy refresh on disconnect', async () => {
    // 1. Both string ('text') and collection ('tags' -> 'items') document-level truncations.
    const spec = {
      openapi: '3.1.0',
      info: { title: 'Big', description: 'd'.repeat(8_200) },
      tags: Array.from({ length: 1_001 }, (_, i) => ({ name: `tag-${i}`, description: `desc ${i}` })),
      paths: { '/items': { get: {} } },
    };
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
    const notices = [...host.shadowRoot!.querySelectorAll('[part="limit"]')].map((node) => node.textContent ?? '');
    expect(notices.length).to.be.at.least(2);
    expect(notices.some((text) => text.includes('1,000') || text.includes('1000'))).to.equal(true);

    // 2. Pre-attached shadow root simulates SSR hydration: navigationHeld defers navigation until post-hydration update.
    const hydrated = document.createElement('lr-openapi-viewer') as LyraOpenapiViewer;
    hydrated.attachShadow({ mode: 'open' });
    hydrated.withNavigation = true;
    hydrated.spec = books;
    document.body.append(hydrated);
    try {
      await waitUntil(() => hydrated.shadowRoot!.querySelector('[part="navigation"]') !== null, 'post-hydration navigation did not render');
      expect(hydrated.shadowRoot!.querySelectorAll('button').length).to.be.greaterThan(0);
    } finally {
      hydrated.remove();
    }

    // 3. Lazy-load refresh awaits an in-progress update and skips its follow-up update when disconnected before it settles.
    let resolveTryIt!: (mod: typeof import('./openapi-try-it.js')) => void;
    const realTryIt = await import('./openapi-try-it.js');
    setOpenapiLazyBridgeLoadersForTest({
      tryIt: () => new Promise((resolve) => { resolveTryIt = resolve; }),
    });
    let lazyHost: LyraOpenapiViewer | undefined;
    try {
      lazyHost = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${books}></lr-openapi-viewer>`);
      lazyHost.operationFetcher = () => new Response('ok');
      await waitUntil(() => resolveTryIt !== undefined, 'tryIt loader was not invoked');

      // Hold the next Lit update so refreshAfterLazyLoad() suspends on super.getUpdateComplete().
      const hostSeam = lazyHost as unknown as { scheduleUpdate: () => void | Promise<unknown> };
      const origScheduleUpdate = hostSeam.scheduleUpdate.bind(lazyHost);
      const origRequestUpdate = lazyHost.requestUpdate.bind(lazyHost);
      let markScheduleEntered!: () => void;
      const scheduleEntered = new Promise<void>((resolve) => { markScheduleEntered = resolve; });
      let releaseHeldUpdate!: () => void;
      let heldUpdate = false;
      hostSeam.scheduleUpdate = () => {
        if (!heldUpdate) {
          heldUpdate = true;
          const held = new Promise<void>((resolve) => { releaseHeldUpdate = resolve; });
          markScheduleEntered();
          return held.then(() => origScheduleUpdate());
        }
        return origScheduleUpdate();
      };

      let enteredRefresh = false;
      let followUpRequests = 0;
      lazyHost.requestUpdate = function (name?: PropertyKey, oldValue?: unknown, options?: unknown) {
        if (enteredRefresh) followUpRequests += 1;
        return origRequestUpdate(name, oldValue, options as never);
      };

      try {
        lazyHost.requestUpdate();
        expect(lazyHost.isUpdatePending).to.equal(true);
        await scheduleEntered;
        expect(releaseHeldUpdate !== undefined).to.equal(true);

        resolveTryIt({
          ...realTryIt,
          OperationExecution: class extends realTryIt.OperationExecution {
            constructor(...args: ConstructorParameters<typeof realTryIt.OperationExecution>) {
              super(...args);
              enteredRefresh = true;
            }
          },
        });
        await waitUntil(() => enteredRefresh, 'tryIt loader reaction did not enter refreshAfterLazyLoad');
        await Promise.resolve();
        // While the held update is still pending, refreshAfterLazyLoad() must wait instead of requesting another update.
        expect(followUpRequests).to.equal(0);

        lazyHost.remove();
        releaseHeldUpdate();
        await lazyHost.updateComplete;
        await Promise.resolve();
        expect(lazyHost.isConnected).to.equal(false);
        expect(followUpRequests).to.equal(0);
      } finally {
        hostSeam.scheduleUpdate = origScheduleUpdate;
        lazyHost.requestUpdate = origRequestUpdate;
      }
    } finally {
      lazyHost?.remove();
      setOpenapiLazyBridgeLoadersForTest();
    }
  });
});
