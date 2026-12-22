import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer } from '../../lr-openapi-viewer.js';

const spec = { openapi: '3.1.0', paths: {
  '/books': { get: { tags: ['Library'], summary: 'List books', responses: {
    '200': { description: 'Titles', content: { 'application/json': { schema: { type: 'string' }, example: '<book>' } } },
  } } },
} };

describe('lr-openapi-viewer', () => {
  it('opens a tagged operation inside a shadow root and renders its schema and example', async () => {
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
    const root = host.shadowRoot!;
    expect(root.querySelector('h2')?.textContent).to.equal('Library');
    const button = root.querySelector('button')!;
    button.click();
    await host.updateComplete;
    expect(button.getAttribute('aria-expanded')).to.equal('true');
    expect(root.querySelector('lr-json-schema-viewer')?.schema?.type).to.equal('string');
    expect(root.querySelector('lr-code-block-core')?.code).to.equal('"<book>"');
    await expect(host).to.be.accessible();
    const search = root.querySelector('input')!;
    search.value = 'unmatched';
    search.dispatchEvent(new Event('input'));
    await host.updateComplete;
    expect(root.textContent).to.include('No matches');
  });

  it('prefers inline data, then fetches the source when that binding is removed', async () => {
    const src = 'data:application/json,' + encodeURIComponent(JSON.stringify(spec));
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${{ openapi: '3.0.0', paths: {} }}
      .strings=${{ noData: 'Empty reference' }} src=${src}></lr-openapi-viewer>`);
    expect(host.shadowRoot!.textContent).to.include('Empty reference');
    host.spec = undefined;
    await waitUntil(() => !!host.shadowRoot?.querySelector('button'));
    host.src = 'javascript:void(0)';
    await waitUntil(() => host.shadowRoot!.textContent!.includes('Failed to load document.'));
    expect(host.shadowRoot!.querySelectorAll('button').length).to.equal(0);
  });
});

describe('OpenAPI operation fragments', () => {
  it('only writes a fragment when a namespace is provided', async () => {
    const original = location.href;
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
    try {
      host.shadowRoot!.querySelector('button')!.click();
      await host.updateComplete;
      expect(location.href).to.equal(original);
      host.hashPrefix = 'reference';
      await host.updateComplete;
      host.shadowRoot!.querySelector('button')!.click();
      expect(location.hash).to.equal('#reference/GET%20%2Fbooks');
    } finally { history.replaceState(history.state, '', original); }
  });
});

describe('OpenAPI request execution', () => {
  it('submits only to an explicit host callback and shows its bounded response', async () => {
    const doc = { openapi: '3.1.0', paths: { '/books/{id}': { post: {
      operationId: 'updateBook', parameters: [{ in: 'path', name: 'id', required: true }],
      requestBody: { required: true }, 'x-codeSamples': [{ lang: 'http', source: 'Custom sample' }],
    } } } };
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${doc}
      .clients=${['http', 'javascript', 'curl']}></lr-openapi-viewer>`);
    const root = host.shadowRoot!;
    root.querySelector('button')!.click();
    await host.updateComplete;
    expect(root.querySelectorAll('form').length).to.equal(0);
    const samples = [...root.querySelectorAll('lr-code-block-core')].map(sample => sample.code);
    expect(samples[0]).to.equal('Custom sample');
    expect(samples[1]).to.include('await fetch(');
    expect(samples[2]).to.include('curl --request POST');
    let calls = 0;
    host.operationFetcher = request => {
      calls++;
      expect(request.method).to.equal('POST');
      expect(request.path).to.equal('/books/{id}');
      expect(request.operationId).to.equal('updateBook');
      expect(request.parameters).to.deep.equal([{ location: 'path', name: 'id', value: '42' }]);
      expect(request.body).to.equal('{"title":"Updated"}');
      return new Response('<sample>', { status: 201 });
    };
    await host.updateComplete;
    expect(calls).to.equal(0);
    const form = root.querySelector('form')!;
    form.querySelector('input')!.value = '42';
    form.querySelector('textarea')!.value = '{"title":"Updated"}';
    form.requestSubmit();
    await waitUntil(() => form.textContent!.includes('HTTP 201'));
    expect(form.querySelector('lr-code-block-core')?.code).to.equal('<sample>');
    expect(calls).to.equal(1);
    host.operationFetcher = () => new Response('x'.repeat(65537));
    await host.updateComplete;
    form.requestSubmit();
    await waitUntil(() => form.textContent!.includes('Error'));
  });

  it('keeps path parameters readable in every generated sample', async () => {
    const doc = { openapi: '3.1.0', paths: { '/shelves/{shelf-id}/books/{id}': { get: {} } } };
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${doc}></lr-openapi-viewer>`);
    const samples = () => [...host.shadowRoot!.querySelectorAll('lr-code-block-core')].map(sample => sample.code);
    host.shadowRoot!.querySelector('button')!.click();
    await host.updateComplete;
    expect(samples()).to.deep.equal(['GET /shelves/{shelf-id}/books/{id} HTTP/1.1']);
    host.clients = ['http', 'javascript', 'curl'];
    await host.updateComplete;
    expect(samples()).to.deep.equal([
      'GET /shelves/{shelf-id}/books/{id} HTTP/1.1',
      'await fetch("https://example.invalid/shelves/{shelf-id}/books/{id}", { method: "GET" });',
      "curl --request GET --globoff --url 'https://example.invalid/shelves/{shelf-id}/books/{id}'",
    ]);
  });

  it('aborts an in-flight call and ignores a late response after closing the operation', async () => {
    let finish!: (response: Response) => void;
    let signal: AbortSignal | undefined;
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
    host.operationFetcher = request => {
      signal = request.signal;
      return new Promise(resolve => { finish = resolve; });
    };
    const root = host.shadowRoot!;
    const toggle = root.querySelector('button')!;
    toggle.click();
    await host.updateComplete;
    root.querySelector('form')!.requestSubmit();
    toggle.click();
    expect(signal?.aborted).to.equal(true);
    finish(new Response('stale'));
    await host.updateComplete;
    toggle.click();
    await host.updateComplete;
    expect(root.querySelector('form')!.textContent).not.to.include('HTTP 200');
  });

  it('forwards strings overrides to composed schema and code-block children and keeps the search input live', async () => {
    const schemaSpec = {
      openapi: '3.1.0',
      paths: {
        '/books': {
          get: {
            tags: ['Library'],
            summary: 'List books',
            responses: {
              '200': {
                description: 'Titles',
                content: {
                  'application/json': {
                    schema: { type: 'object', required: ['title'], properties: { title: { type: 'string' } } },
                    example: { title: 'Dune' },
                  },
                },
              },
            },
          },
        },
      },
    };
    const host = await fixture<LyraOpenapiViewer>(html`
      <lr-openapi-viewer
        .spec=${schemaSpec}
        .strings=${{ copy: 'Copier', schemaViewerRequired: 'Obligatoire' }}
      ></lr-openapi-viewer>
    `);
    const root = host.shadowRoot!;
    root.querySelector('button')!.click();
    await host.updateComplete;
    const schemaViewer = root.querySelector('lr-json-schema-viewer') as HTMLElement & { updateComplete: Promise<boolean> };
    const codeBlock = root.querySelector('lr-code-block-core') as HTMLElement & { updateComplete: Promise<boolean> };
    await schemaViewer.updateComplete;
    await codeBlock.updateComplete;
    expect(schemaViewer.shadowRoot!.textContent).to.include('Obligatoire');
    expect(codeBlock.shadowRoot!.textContent).to.include('Copier');

    const search = root.querySelector<HTMLInputElement>('input')!;
    search.value = 'stale-dom-edit';
    host.requestUpdate();
    await host.updateComplete;
    expect(search.value).to.equal('');
  });
});
