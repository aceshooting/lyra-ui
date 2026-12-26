import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraOpenapiViewer, OpenapiOperationRequest } from '../../lr-openapi-viewer.js';
import '../../lr-openapi-viewer.js';
import {
  exampleCode,
  firstEntriesBounded,
  readReference,
  resolveNestedSchema,
  resolveReference,
  schemaNames,
} from './openapi-reference.js';

const books = { openapi: '3.1.0', paths: { '/books': { get: { summary: 'Books' } } } };
const rootOf = (viewer: LyraOpenapiViewer) => viewer.shadowRoot!;
const toggle = (viewer: LyraOpenapiViewer) => rootOf(viewer).querySelector('button')!;

describe('OpenAPI admission and local references', () => {
  it('names the local schemas an operation uses, and none of another document', () => {
    const { doc, operations } = readReference({ openapi: '3.1.0', paths: { '/books': { get: {
      parameters: [{ schema: { $ref: '#/components/schemas/Page' } }, { $ref: 'other.json#/components/schemas/Far' }, { $ref: `#/${'a'.repeat(5000)}` }],
    } } } });
    expect(schemaNames(doc, operations[0]!)).to.deep.equal(['Page']);
  });

  it('retains unresolved references and terminates cyclic chains', () => {
    const doc = { A: { $ref: '#/B' }, B: { $ref: '#/A' } };
    expect(resolveReference(doc, doc.A)).to.equal(doc.A);
    expect(exampleCode(Array.from({ length: 300 }, () => 1))).to.equal(undefined);
    for (const ref of ['#/missing', '#/%', '#/constructor', 'https://example.invalid/schema']) {
      const unresolved = { $ref: ref };
      expect(resolveReference(doc, unresolved)).to.equal(unresolved);
    }
    const nestedDoc = {
      components: {
        schemas: {
          Tag: { type: 'string' },
          Item: { type: 'object', properties: { tag: { $ref: '#/components/schemas/Tag' } } },
          Broken: { $ref: '#/components/schemas/Missing' },
        },
      },
    };
    const composite = resolveNestedSchema(nestedDoc, {
      allOf: [{ $ref: '#/components/schemas/Item' }, { $ref: '#/components/schemas/Broken' }],
      items: { $ref: '#/components/schemas/Tag' },
      additionalProperties: { $ref: '#/components/schemas/Tag' },
      not: { $ref: '#/components/schemas/Tag' },
      description: 'Composite',
    }) as Record<string, unknown>;
    const allOf = composite['allOf'] as Record<string, unknown>[];
    expect((allOf[0]!['properties'] as Record<string, Record<string, unknown>>)['tag']?.['type']).to.equal('string');
    expect(allOf[1]!['$ref']).to.equal('#/components/schemas/Broken');
    expect((composite['items'] as Record<string, unknown>)['type']).to.equal('string');
    expect((composite['additionalProperties'] as Record<string, unknown>)['type']).to.equal('string');
    expect((composite['not'] as Record<string, unknown>)['type']).to.equal('string');
    expect(resolveNestedSchema(nestedDoc, true)).to.equal(true);
    expect(resolveNestedSchema(nestedDoc, null)).to.equal(null);
    expect(resolveNestedSchema(nestedDoc, { type: 'number' })).to.deep.equal({ type: 'number' });
  });

  it('keeps a schema property called __proto__ as a property', () => {
    const doc = JSON.parse('{"components":{"schemas":{"Meta":{"type":"string","format":"uuid"},'
      + '"Odd":{"type":"object","properties":{"__proto__":{"$ref":"#/components/schemas/Meta"},"ok":{"type":"integer"}}}}}}') as Record<string, never>;
    const resolved = resolveNestedSchema(doc, { $ref: '#/components/schemas/Odd' }) as { properties: Record<string, unknown> };
    expect(Object.keys(resolved.properties)).to.deep.equal(['__proto__', 'ok']);
    expect(Object.getPrototypeOf(resolved.properties)).to.equal(Object.prototype);
    expect(resolved.properties['format']).to.equal(undefined);
  });

  it('rejects invalid and over-budget documents, and admits only actual operation paths', () => {
    expect(() => readReference({ openapi: '2.0', paths: {} })).to.throw(TypeError);
    expect(() => readReference({ openapi: '3.1.0', paths: [] })).to.throw(TypeError);
    const paths = Object.fromEntries(Array.from({ length: 1001 }, (_, index) => ['/' + index, { get: {} }]));
    expect(() => readReference({ openapi: '3.1.0', paths })).to.throw(RangeError);
    const result = readReference({ openapi: '3.1.0', paths: { 'x-metadata': { get: {} },
      '/books': { parameters: [{ in: 'query', name: 'q' }], get: {}, post: ['invalid'] } } });
    expect(result.operations.map(op => [op.method, op.path, op.parameters.length])).to.deep.equal([['GET', '/books', 1]]);
  });
});

describe('OpenAPI reference browsing', () => {
  it('resolves inherited parameter overrides and named examples while omitting unusable previews', async () => {
    const cycle: Record<string, unknown> = {};
    cycle['self'] = cycle;
    const viewer = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${{
      openapi: '3.1.0', components: { examples: { valid: { value: { count: 2 } } } },
      paths: { '/books': { parameters: [{ name: 'q', in: 'query', description: 'Inherited text' }, { $ref: '#/unknown' }],
        get: { parameters: [{ name: 'q', in: 'query', description: 'Override text', schema: false }],
          responses: { '200': { content: { 'application/json': { schema: true, examples: {
            sample: { $ref: '#/components/examples/valid' }, external: { externalValue: '/example' },
            cycle: { value: cycle }, huge: { value: 'x'.repeat(8193) },
          } } } } }, 'x-codeSamples': [{ lang: 'ruby', source: 'client.books' }] },
      } },
    }}></lr-openapi-viewer>`);
    toggle(viewer).click();
    await viewer.updateComplete;
    const root = rootOf(viewer);
    expect(root.textContent).to.include('Override text');
    expect(root.textContent).not.to.include('Inherited text');
    expect(root.textContent).to.include('#/unknown');
    expect([...root.querySelectorAll('code')].map(node => node.textContent)).to.include.members(['false', 'true', 'sample']);
    expect([...root.querySelectorAll('lr-code-block-core')].map(block => block.code)).to.deep.equal(['{\n  "count": 2\n}', 'client.books']);
    viewer.clients = ['unknown', 'http', null as unknown as string];
    await viewer.updateComplete;
    expect([...root.querySelectorAll('lr-code-block-core')].map(block => block.code)).to.deep.equal(['{\n  "count": 2\n}', 'GET /books HTTP/1.1']);
    viewer.spec = null;
    await viewer.updateComplete;
    expect(root.textContent).to.include('Failed to load document.');
    expect(root.querySelectorAll('button').length).to.equal(0);
  });

  it('browses a referenced provider path and submits only its resolved parameter fields', async () => {
    const path = '/libraries/{libraryId}/books/{bookId}';
    const viewer = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${{
      openapi: '3.1.1',
      paths: { [path]: { $ref: '#/components/pathItems/books~1lookup' }, '/invalid': { get: null, post: false } },
      components: {
        pathItems: { 'books/lookup': {
          parameters: [{ $ref: '#/components/parameters/book~0id' }, { $ref: '#/components/parameters/missing' }],
          get: { operationId: 'findBook', responses: { '404': { $ref: 'responses.json#/Missing' } } },
        } },
        parameters: { 'book~id': { in: 'path', name: 'bookId', required: true } },
      },
    }}></lr-openapi-viewer>`);
    let request: OpenapiOperationRequest | undefined;
    viewer.operationFetcher = input => { request = input; return Promise.resolve(new Response(null, { status: 204 })); };
    const root = rootOf(viewer);
    expect(root.querySelectorAll('button').length).to.equal(1);
    toggle(viewer).click();
    await viewer.updateComplete;
    expect(root.textContent).to.include('#/components/parameters/missing');
    expect(root.textContent).to.include('responses.json#/Missing');
    const form = root.querySelector('form')!;
    const inputs = form.querySelectorAll('input');
    expect(inputs.length).to.equal(1);
    form.requestSubmit();
    expect(request).to.equal(undefined);
    inputs[0]!.value = 'a/b ?';
    form.requestSubmit();
    await waitUntil(() => form.textContent!.includes('HTTP 204'));
    expect(request?.path).to.equal(path);
    expect(request?.operationId).to.equal('findBook');
    expect(request?.parameters).to.deep.equal([{ location: 'path', name: 'bookId', value: 'a/b ?', style: 'simple', explode: false }]);
  });

  it('keeps new inline content when an older response body finishes and reloads a URL on reconnect', async () => {
    const original = window.fetch;
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    let calls = 0;
    window.fetch = async () => {
      calls++;
      if (calls === 1) return new Response(new ReadableStream({ start(controller) { stream = controller; } }));
      return new Response(JSON.stringify(books));
    };
    try {
      const container = await fixture<HTMLElement>(html`<div><lr-openapi-viewer src="/books.json"></lr-openapi-viewer></div>`);
      const viewer = container.querySelector('lr-openapi-viewer')!;
      await waitUntil(() => !!stream);
      viewer.spec = { openapi: '3.1.0', paths: { '/new': { get: {} } } };
      await viewer.updateComplete;
      stream.enqueue(new TextEncoder().encode(JSON.stringify(books)));
      stream.close();
      viewer.remove();
      container.append(viewer);
      await viewer.updateComplete;
      expect(toggle(viewer).textContent).to.include('/new');
      expect(calls).to.equal(1);
      viewer.spec = undefined;
      await waitUntil(() => rootOf(viewer).querySelector('button')?.textContent?.includes('/books'));
      // A same-task move keeps the loaded reference; a genuine reconnect reloads the URL.
      viewer.remove();
      container.append(viewer);
      await viewer.updateComplete;
      expect(calls).to.equal(2);
      viewer.remove();
      await new Promise(resolve => setTimeout(resolve, 0));
      container.append(viewer);
      await waitUntil(() => calls === 3 && rootOf(viewer).querySelector('button')?.textContent?.includes('/books'));
    } finally { window.fetch = original; }
  });

  it('cancels the pending operation when a malformed fragment closes it', async () => {
    const prior = location.href;
    const state: unknown = history.state;
    try {
      history.replaceState(state, '', '#reference/GET%20%2Fbooks');
      const viewer = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer hash-prefix="reference" .spec=${books}></lr-openapi-viewer>`);
      expect(toggle(viewer).getAttribute('aria-expanded')).to.equal('true');
      toggle(viewer).click();
      expect(location.hash).to.equal('#reference');
      await viewer.updateComplete;
      let pending: OpenapiOperationRequest | undefined;
      viewer.operationFetcher = request => {
        pending = request;
        return new Promise(resolve => request.signal.addEventListener('abort', () => resolve(new Response('cancelled'))));
      };
      toggle(viewer).click();
      await viewer.updateComplete;
      rootOf(viewer).querySelector('form')!.requestSubmit();
      history.replaceState(state, '', '#reference/%');
      window.dispatchEvent(new Event('hashchange'));
      await viewer.updateComplete;
      expect(toggle(viewer).getAttribute('aria-expanded')).to.equal('false');
      expect(pending?.signal.aborted).to.equal(true);
    } finally { history.replaceState(state, '', prior); }
  });

  it('keeps reference navigation usable when the embedding document restricts history changes', async () => {
    const viewer = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer hash-prefix="books-reference" .spec=${books}></lr-openapi-viewer>`);
    const replace = history.replaceState;
    const hash = location.hash;
    try {
      history.replaceState = () => { throw new DOMException('History unavailable', 'SecurityError'); };
      toggle(viewer).click();
      await viewer.updateComplete;
      expect(toggle(viewer).getAttribute('aria-expanded')).to.equal('true');
      expect(location.hash).to.equal(hash);
    } finally { history.replaceState = replace; }
  });

  it('suppresses repeat submissions and reports only the current handler result', async () => {
    const viewer = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${{
      openapi: '3.0.0', paths: { '/books': { get: { parameters: [{ in: 'query', name: 'q' }] } } },
    }}></lr-openapi-viewer>`);
    let captured: OpenapiOperationRequest | undefined;
    let calls = 0;
    let finish!: (response: Response) => void;
    viewer.operationFetcher = request => {
      captured = request;
      calls++;
      return new Promise(resolve => { finish = resolve; });
    };
    toggle(viewer).click();
    await viewer.updateComplete;
    const form = rootOf(viewer).querySelector('form')!;
    form.querySelector('input')!.disabled = true;
    form.requestSubmit();
    form.requestSubmit();
    await viewer.updateComplete;
    expect(calls).to.equal(1);
    expect(captured?.parameters[0]?.value).to.equal('');
    expect(form.textContent).to.include('Loading');
    viewer.operationFetcher = () => Promise.reject(new Error('Internal transport detail'));
    await viewer.updateComplete;
    expect(captured?.signal.aborted).to.equal(true);
    finish(new Response('obsolete'));
    form.requestSubmit();
    await waitUntil(() => form.textContent!.includes('Error'));
    expect(form.textContent).not.to.include('Internal transport detail');
    expect(form.querySelectorAll('lr-code-block-core').length).to.equal(0);
  });

  it('merges keywords beside a reference, keeps plain lists and ignores inherited keys', () => {
    const doc = { A: { type: 'string', title: 'A' } };
    const inherited = (own: object): object => Object.assign(Object.create({ stray: { $ref: '#/A' } }) as object, own);
    expect(resolveNestedSchema(doc, inherited({ $ref: '#/A', title: 'Local' }))).to.deep.equal({ type: 'string', title: 'Local' });
    const plain = { allOf: [{ type: 'string' }], properties: inherited({ a: { type: 'number' } }) };
    expect(resolveNestedSchema(doc, plain) === plain).to.equal(true);
    const mixed = resolveNestedSchema(doc, inherited({ properties: inherited({ a: { $ref: '#/A' } }) }));
    expect(mixed).to.deep.equal({ properties: { a: { type: 'string', title: 'A' } } });
    expect(resolveReference(doc, { $ref: `#/${'x'.repeat(5_000)}` })).to.have.property('$ref');
  });

  it('leaves references past the node budget literal', () => {
    const doc = { A: { type: 'string' } };
    const many = resolveNestedSchema(doc, { allOf: Array.from({ length: 600 }, () => ({ $ref: '#/A' })) }) as { allOf: object[] };
    expect(many.allOf[0]).to.deep.equal({ type: 'string' });
    expect(many.allOf[599]).to.deep.equal({ $ref: '#/A' });
  });

  it('bounds inherited keys, nested schema depth, tag counts, and oversized tag strings', () => {
    const withInherited = Object.assign(
      Object.create({ inheritedKey: 'skip' }) as Record<string, unknown>,
      { ownKey: 'keep' },
    );
    expect(firstEntriesBounded(withInherited, 5)).to.deep.equal({
      entries: [['ownKey', 'keep']],
      truncated: false,
    });

    let deep: Record<string, unknown> = { type: 'string' };
    for (let depth = 0; depth < 26; depth += 1) deep = { items: deep };
    const depthLimits: number[] = [];
    const resolvedDeep = resolveNestedSchema({}, deep, 512, (limit) => depthLimits.push(limit));
    expect(depthLimits).to.deep.equal([24]);
    expect(resolvedDeep === deep).to.equal(true);

    const manyTags = [
      { name: 'oversized', description: 'd'.repeat(8_200) },
      ...Array.from({ length: 1_000 }, (_, index) => ({ name: `tag-${index}`, description: `Desc ${index}` })),
    ];
    const reference = readReference({ openapi: '3.1.0', paths: {}, tags: manyTags });
    expect(reference.tags.size).to.equal(1_000);
    expect(reference.tags.get('oversized')?.length).to.equal(8_192);
    expect(reference.truncations).to.deep.include({ kind: 'tags', limit: 1_000 });
    expect(reference.truncations).to.deep.include({ kind: 'strings', limit: 8_192 });
  });
});
