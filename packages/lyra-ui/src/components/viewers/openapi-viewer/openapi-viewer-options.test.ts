import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer, OpenapiOperationRequest } from '../../lr-openapi-viewer.js';
import { indentJsonText, indentedAnswer } from './openapi-json-indent.js';

const spec = { openapi: '3.1.0', components: {
  schemas: { 'Book/Title': { type: 'string' }, Author: { type: 'object' } },
  responses: { Found: { content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Author' } } } } } },
}, paths: {
  '/one': { get: { description: 'Lists every *overdue* loan', responses: { 200: { $ref: '#/components/responses/Found' } } } },
  '/two': { post: { requestBody: { content: { 'application/json': {
    schema: { $ref: '#/components/schemas/Book~1Title' }, example: { $ref: '#/components/schemas/Author' },
  } } } } },
  '/four': { get: { responses: { default: {
    headers: { example: { schema: { $ref: '#/components/schemas/HeaderType' } } },
    content: { 'application/json': { schema: { properties: {
      example: { $ref: '#/components/schemas/Problem' },
      other: { default: { $ref: '#/components/schemas/Author' } },
    } } } },
  } } } },
  '/three': { get: { parameters: [{ $ref: '#/%' }, { $ref: '#/components/schemas/%' }] } },
} };
const operations = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[data-operation]')].map(entry => entry.dataset['operation']);
const open = async (host: LyraOpenapiViewer, index = 0): Promise<void> => {
  host.shadowRoot!.querySelectorAll<HTMLButtonElement>('[data-operation] > button')[index]!.click();
  await host.updateComplete;
};

describe('OpenAPI search field', () => {
  it('takes focus through focusSearch() and does nothing without operations', async () => {
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer></lr-openapi-viewer>`);
    document.createElement('lr-openapi-viewer').focusSearch();
    host.focusSearch();
    expect(host.shadowRoot!.activeElement === null).to.equal(true);
    host.spec = spec;
    await host.updateComplete;
    host.focusSearch({ preventScroll: true });
    expect(host.shadowRoot!.activeElement?.getAttribute('part')).to.equal('search-input');
  });

  it('finds descriptions and the schemas an operation refers to, but not sample data', async () => {
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
    const root = host.shadowRoot!;
    for (const [text, found] of [
      ['OVERDUE', ['GET /one']], ['author', ['GET /one']], ['book/title', ['POST /two']],
      ['Problem', ['GET /four']], ['HeaderType', ['GET /four']], ['Found', []],
    ] as const) {
      const input = root.querySelector('input')!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await host.updateComplete;
      expect(operations(root)).to.deep.equal(found);
    }
  });
});

describe('OpenAPI request parameters', () => {
  it('carry schema and serialization, with the defaults of the specification', async () => {
    let request: OpenapiOperationRequest | undefined;
    const doc = { openapi: '3.1.0', components: { schemas: { Tag: { type: 'string' } } }, paths: { '/books': { get: { parameters: [
      { in: 'query', name: 'tag', schema: { type: 'array', items: { $ref: '#/components/schemas/Tag' } } },
      { in: 'query', name: 'ids', style: 'pipeDelimited' }, { in: 'query', name: 'flat', explode: false }, { in: 'header', name: 'X-A' },
      { in: 'query', name: 'filter', content: { 'application/json': { schema: { type: 'object' } } } },
    ] } } } };
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${doc}
      .operationFetcher=${(sent: OpenapiOperationRequest) => { request = sent; return new Response(''); }}></lr-openapi-viewer>`);
    await open(host);
    const form = host.shadowRoot!.querySelector('form')!;
    form.querySelector('input')!.value = 'a,b';
    form.requestSubmit();
    await waitUntil(() => request !== undefined);
    expect(request!.parameters).to.deep.equal([
      { location: 'query', name: 'tag', value: 'a,b', schema: { type: 'array', items: { type: 'string' } }, style: 'form', explode: true },
      { location: 'query', name: 'ids', value: '', style: 'pipeDelimited', explode: false },
      { location: 'query', name: 'flat', value: '', style: 'form', explode: false },
      { location: 'header', name: 'X-A', value: '', style: 'simple', explode: false },
      { location: 'query', name: 'filter', value: '', schema: { type: 'object' } },
    ]);
  });
});

describe('OpenAPI JSON answers', () => {
  it('indents a complete JSON answer only when asked to', async () => {
    const text = '{"id":12345678901234567890,"tags":[]}';
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}
      .operationFetcher=${() => new Response(text, { headers: { 'content-type': 'application/problem+json; charset=utf-8' } })}></lr-openapi-viewer>`);
    await open(host);
    const code = () => host.shadowRoot!.querySelector<HTMLElement & { code: string }>('[part="response"] lr-code-block-core')?.code;
    host.shadowRoot!.querySelector('form')!.requestSubmit();
    await waitUntil(() => code() !== undefined);
    expect(code()).to.equal(text);
    host.indentJson = true;
    await host.updateComplete;
    expect(code()).to.equal('{\n  "id": 12345678901234567890,\n  "tags": []\n}');
  });

  it('keeps every token, and text that is cut, not JSON or too deep', () => {
    expect(indentJsonText('[ {"a" : "x\\"},[" , "a":1e400},[ ] ,{}, -0.50]'))
      .to.equal('[\n  {\n    "a": "x\\"},[",\n    "a": 1e400\n  },\n  [],\n  {},\n  -0.50\n]');
    for (const text of ['', '{"a":', '3', '"x"', '['.repeat(101) + ']'.repeat(101)]) expect(indentJsonText(text)).to.equal(text);
    const answer = { status: 200, headers: [['Content-Type', 'application/json']] as const, text: '[1]', truncated: false, size: 3 };
    expect(indentedAnswer(answer)).to.equal('[\n  1\n]');
    expect(indentedAnswer({ ...answer, truncated: true })).to.equal('[1]');
    expect(indentedAnswer({ ...answer, headers: [] })).to.equal('[1]');
    expect(indentedAnswer({ ...answer, text: undefined })).to.equal(undefined);
  });
});

describe('OpenAPI history', () => {
  const opened = (host: LyraOpenapiViewer) => host.shadowRoot!.querySelector('[data-operation] > [aria-expanded="true"]')?.parentElement?.dataset['operation'];

  it('adds an entry per operation only with hash-history="push", and Back returns to the previous one', async () => {
    const { href } = location;
    history.pushState(null, '', '#api');
    try {
      const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer hash-prefix="api" .spec=${spec}></lr-openapi-viewer>`);
      const { length } = history;
      await open(host);
      expect(history.length).to.equal(length);
      host.setAttribute('hash-history', 'push');
      await open(host, 1);
      expect(history.length).to.equal(length + 1);
      const { hash } = location;
      const back = oneEvent(window, 'hashchange');
      history.back();
      await back;
      await host.updateComplete;
      expect(opened(host)).to.equal('GET /one');
      const forward = oneEvent(window, 'hashchange');
      history.forward();
      await forward;
      await host.updateComplete;
      expect(location.hash).to.equal(hash);
      expect(opened(host)).to.equal('POST /two');
      expect(history.length).to.equal(length + 1);
      host.setAttribute('hash-history', 'other');
      expect(host.hashHistory).to.equal('replace');
    } finally { history.replaceState(null, '', href); }
  });
});
