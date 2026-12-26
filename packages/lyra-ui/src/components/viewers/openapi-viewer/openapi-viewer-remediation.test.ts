import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer } from '../../lr-openapi-viewer.js';
import { resolveReference } from './openapi-reference.js';
import { viewerHostRole } from '../viewer-semantic-owner.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';

const spec = { openapi: '3.1.0', paths: {
  '/books': { get: { tags: ['Library'], summary: 'List books', responses: {
    '200': { description: 'Titles', content: { 'application/json': { schema: { type: 'string' }, example: 'x' } } },
    '404': { $ref: '#/external/missing' },
  } } },
} };

async function opened(doc: unknown = spec): Promise<LyraOpenapiViewer> {
  const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${doc}></lr-openapi-viewer>`);
  host.shadowRoot!.querySelector('button')!.click();
  await host.updateComplete;
  return host;
}

describe('lr-openapi-viewer remediation', () => {
  it('resolves array-index pointer tokens', () => {
    const target = { type: 'integer' };
    const doc = { list: [{ type: 'string' }, target] };
    expect(resolveReference(doc, { $ref: '#/list/1' })).to.equal(target);
    for (const ref of ['#/list/2', '#/list/01', '#/list/-', '#/list/length']) {
      const node = { $ref: ref };
      expect(resolveReference(doc, node)).to.equal(node);
    }
  });

  it('keeps composed child events inside the viewer', async () => {
    const host = await opened();
    const seen: string[] = [];
    for (const type of ['lr-schema-select', 'lr-copy', 'lr-toggle', 'lr-text-select'])
      host.addEventListener(type, () => { seen.push(type); });
    const schema = host.shadowRoot!.querySelector('lr-json-schema-viewer')!;
    const code = host.shadowRoot!.querySelector('lr-code-block-core')!;
    schema.dispatchEvent(new CustomEvent('lr-schema-select', { bubbles: true, composed: true }));
    code.dispatchEvent(new CustomEvent('lr-copy', { bubbles: true, composed: true }));
    code.dispatchEvent(new CustomEvent('lr-toggle', { bubbles: true, composed: true }));
    code.dispatchEvent(new CustomEvent('lr-text-select', { bubbles: true, composed: true }));
    expect(seen).to.deep.equal([]);
  });

  it('ignores src changes while spec takes precedence', async () => {
    const host = await opened();
    host.src = 'data:application/json,{}';
    await host.updateComplete;
    expect(host.shadowRoot!.querySelector('button')!.getAttribute('aria-expanded')).to.equal('true');
  });

  it('completes an in-flight Try-It request when ignored src changes while spec owns the view', async () => {
    let finish!: (response: Response) => void;
    const host = await opened();
    host.operationFetcher = () => new Promise<Response>((resolve) => { finish = resolve; });
    await host.updateComplete;
    const form = host.shadowRoot!.querySelector('form')!;
    form.requestSubmit();
    await host.updateComplete;
    host.src = 'data:application/json,{}';
    await host.updateComplete;
    finish(new Response('ok', { status: 200 }));
    await waitUntil(() => form.textContent!.includes('HTTP 200'));
    expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).to.equal(false);
  });

  it('cancels execution and rebinds hash tracking when adopted into another document', async () => {
    let signal: AbortSignal | undefined;
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer hash-prefix="api" .spec=${spec}></lr-openapi-viewer>`);
    host.operationFetcher = (request) => {
      signal = request.signal;
      return new Promise<Response>(() => {});
    };
    host.shadowRoot!.querySelector('button')!.click();
    await host.updateComplete;
    host.shadowRoot!.querySelector('form')!.requestSubmit();
    await host.updateComplete;

    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const childDoc = frame.contentDocument!;
      childDoc.body.append(host);
      await host.updateComplete;
      expect(signal?.aborted).to.equal(true);
      const childWin = frame.contentWindow as Window & typeof globalThis;
      childWin.location.hash = '#api/GET%20%2Fbooks';
      childWin.dispatchEvent(new childWin.HashChangeEvent('hashchange'));
      await host.updateComplete;
      expect(host.shadowRoot!.querySelector('button')!.getAttribute('aria-expanded')).to.equal('true');
    } finally {
      frame.remove();
    }
  });

  it('memoizes resolved operation detail across unrelated re-renders and clears it on spec change', async () => {
    const doc = {
      openapi: '3.1.0',
      info: { title: 'Books API' },
      paths: {
        '/books': {
          get: {
            tags: ['Library'],
            summary: 'List books',
            responses: {
              '200': {
                description: 'Titles',
                content: { 'application/json': { schema: { type: 'string' }, example: 'x' } },
              },
            },
          },
        },
      },
    };
    const host = await opened(doc);
    const firstSchema = host.shadowRoot!.querySelector('lr-json-schema-viewer')!.schema;
    host.clients = ['curl'];
    await host.updateComplete;
    const secondSchema = host.shadowRoot!.querySelector('lr-json-schema-viewer')!.schema;
    expect(secondSchema === firstSchema).to.equal(true);
    host.spec = structuredClone(doc);
    await host.updateComplete;
    host.shadowRoot!.querySelector('button')!.click();
    await host.updateComplete;
    const thirdSchema = host.shadowRoot!.querySelector('lr-json-schema-viewer')!.schema;
    expect(thirdSchema !== firstSchema).to.equal(true);
  });

  it('ignores a non-array clients value and keeps duplicate authored samples', async () => {
    const doc = { openapi: '3.1.0', paths: { '/a': { get: { 'x-codeSamples': [
      { lang: 'JS', source: 'one()' }, { lang: 'js', source: 'two()' },
    ] } } } };
    const host = await opened(doc);
    const codes = () => [...host.shadowRoot!.querySelectorAll('lr-code-block-core')].map(block => block.code);
    expect(codes()).to.deep.equal(['one()', 'two()']);
    host.clients = 'curl' as unknown as readonly string[];
    await host.updateComplete;
    expect(codes()).to.deep.equal(['one()', 'two()']);
  });

  it('separates description from an unresolved reference and omits an empty description', async () => {
    const host = await opened();
    const operation = host.shadowRoot!.querySelector('[part="operation"]')!;
    expect(operation.firstElementChild?.localName).to.equal('h3');
    expect(operation.textContent).to.include('#/external/missing');
    expect(operation.textContent).not.to.include('Titles#/');
  });

  it('styles disabled actions, errors and isolates code direction', async () => {
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer dir="rtl" .spec=${spec}
      .operationFetcher=${() => new Promise<Response>(() => {})}></lr-openapi-viewer>`);
    const root = host.shadowRoot!;
    root.querySelector('button')!.click();
    await host.updateComplete;
    root.querySelector('form')!.requestSubmit();
    await host.updateComplete;
    const submit = root.querySelector<HTMLButtonElement>('form button[type="submit"]')!;
    expect(submit.disabled).to.equal(true);
    expect(getComputedStyle(submit).cursor).to.equal('not-allowed');
    expect(getComputedStyle(root.querySelector('code')!).direction).to.equal('ltr');
    const failed = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${null}></lr-openapi-viewer>`);
    const probe = document.createElement('span');
    probe.style.color = 'var(--lr-color-danger)';
    document.body.append(probe);
    try {
      expect(getComputedStyle(failed.shadowRoot!.querySelector('[part="error"]')!).color).to.equal(getComputedStyle(probe).color);
    } finally { probe.remove(); }
  });
});

describe('lr-openapi-viewer host naming', () => {
  it('exposes a labelled host as a region and gives unlabelled references a default region name', async () => {
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer aria-label="Library API" .spec=${spec}></lr-openapi-viewer>`);
    expect(viewerHostRole(host)).to.equal('region');
    expect(host.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('aria-label')).to.equal(false);
    const unlabelled = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
    expect(viewerHostRole(unlabelled)).to.equal(null);
    expect(unlabelled.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Document viewer');
    const titled = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${{ ...spec, info: { title: 'Catalog API' } }}></lr-openapi-viewer>`);
    expect(titled.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Catalog API');
    const suppressed = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer aria-label="" .spec=${spec}></lr-openapi-viewer>`);
    expect(suppressed.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('aria-label')).to.equal(false);
    await expect(host).to.be.accessible();
    await expect(unlabelled).to.be.accessible();
    await expect(suppressed).to.be.accessible();
  });
});

describe('lr-openapi-viewer hostile inputs, focus and lifecycle', () => {
  const executable = { openapi: '3.1.0', paths: { '/books': { post: { operationId: 'addBook', responses: {} } } } };

  it('keeps a local pointer to an array literal instead of resolving it to an empty object', () => {
    const doc = { tags: [{ name: 'Library' }] };
    const node = { $ref: '#/tags' };
    expect(resolveReference(doc, node)).to.equal(node);
  });

  it('snapshots clients on assignment without running accessors or tracking later mutation', async () => {
    const host = await opened(executable);
    const { proxy, revoke } = Proxy.revocable(['http'], {});
    revoke();
    host.clients = proxy as unknown as string[];
    await host.updateComplete;
    expect(host.shadowRoot!.querySelectorAll('lr-code-block-core').length).to.equal(1);

    const guarded = ['curl'];
    let reads = 0;
    Object.defineProperty(guarded, 1, { enumerable: true, get() { reads++; return 'http'; } });
    host.clients = guarded;
    await host.updateComplete;
    expect(reads).to.equal(0);
    expect(host.clients).to.equal(undefined);

    const clients = ['curl', 'x'.repeat(65)];
    host.clients = clients;
    clients.push('javascript');
    host.requestUpdate();
    await host.updateComplete;
    expect([...host.shadowRoot!.querySelectorAll('lr-code-block-core')].map(sample => sample.code))
      .to.deep.equal([`curl --request POST --url 'https://example.invalid/books'`]);
    expect(Object.isFrozen(host.clients)).to.equal(true);
    expect(host.clients).to.deep.equal(['curl']);
  });

  it('keeps its internal text-entry input events inside the viewer', async () => {
    const host = await opened(executable);
    let leaked = 0;
    host.addEventListener('input', () => { leaked++; });
    const search = host.shadowRoot!.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'books';
    search.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await host.updateComplete;
    expect(leaked).to.equal(0);
    expect(host.shadowRoot!.querySelector('[aria-expanded="true"]') !== null).to.equal(true);
  });

  it('moves focus to Cancel while a request is pending and back to Try it afterwards', async () => {
    let finish!: (response: Response) => void;
    const host = await opened(executable);
    host.operationFetcher = () => new Promise(resolve => { finish = resolve; });
    await host.updateComplete;
    const root = host.shadowRoot!;
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    await focusByKeyboard(submit);
    submit.form!.requestSubmit(submit);
    await host.updateComplete;
    const cancel = root.querySelector<HTMLButtonElement>('form button[type="button"]')!;
    expect(root.activeElement === cancel, 'pending request focuses Cancel').to.equal(true);
    cancel.click();
    await host.updateComplete;
    expect(root.activeElement === root.querySelector('button[type="submit"]'), 'cancel returns to Try it').to.equal(true);
    await focusByKeyboard(root.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    root.querySelector('form')!.requestSubmit(root.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    await host.updateComplete;
    finish(new Response('done', { status: 200 }));
    await waitUntil(() => root.querySelector('form')!.textContent!.includes('HTTP 200'));
    expect(root.activeElement === root.querySelector('button[type="submit"]'), 'completion returns to Try it').to.equal(true);
  });

  it('treats a missing or non-finite response status as a failure', async () => {
    for (const status of [Number.NaN, undefined, 1000, 2.5]) {
      const host = await opened(executable);
      const root = host.shadowRoot!;
      host.operationFetcher = () => {
        const fake = new Response('body');
        Object.defineProperty(fake, 'status', { value: status });
        return fake;
      };
      await host.updateComplete;
      root.querySelector('form')!.requestSubmit();
      await waitUntil(() => /Error|HTTP/.test(root.querySelector('form')!.textContent ?? ''));
      expect(root.querySelector('form')!.textContent, String(status)).to.include('Error');
      expect(root.querySelector('form')!.textContent, String(status)).to.not.include('HTTP');
    }
  });

  it('announces every repeated execution failure and every repeated source failure', async () => {
    const host = await opened(executable);
    host.strings = { statusError: 'Request failed', documentPreviewFailedToLoad: 'Reference failed' };
    host.operationFetcher = () => { throw new Error('offline'); };
    await host.updateComplete;
    const root = host.shadowRoot!;
    const count = (text: string) => sinkTexts('assertive').filter(message => message === text).length;
    const before = count('Request failed');
    root.querySelector('form')!.requestSubmit();
    await host.updateComplete;
    root.querySelector('form')!.requestSubmit();
    await host.updateComplete;
    expect(count('Request failed') - before).to.equal(2);

    const reference = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .strings=${{ documentPreviewFailedToLoad: 'Reference failed once more' }}></lr-openapi-viewer>`);
    reference.src = 'javascript:void(1)';
    await reference.updateComplete;
    reference.src = 'javascript:void(2)';
    await reference.updateComplete;
    expect(count('Reference failed once more')).to.equal(2);
  });

  it('keeps its reference, filter, selection and pending request across a same-task DOM move', async () => {
    const original = window.fetch;
    let fetches = 0;
    window.fetch = (() => { fetches++; return Promise.resolve(new Response(JSON.stringify(executable))); }) as typeof window.fetch;
    try {
      const parent = await fixture<HTMLDivElement>(html`<div><lr-openapi-viewer src="https://example.test/openapi.json"></lr-openapi-viewer><section></section></div>`);
      const host = parent.querySelector('lr-openapi-viewer') as LyraOpenapiViewer;
      await waitUntil(() => host.shadowRoot!.querySelector('[aria-expanded]') !== null);
      const root = host.shadowRoot!;
      root.querySelector<HTMLButtonElement>('[aria-expanded]')!.click();
      await host.updateComplete;
      let signal: AbortSignal | undefined;
      host.operationFetcher = request => { signal = request.signal; return new Promise(() => undefined); };
      await host.updateComplete;
      root.querySelector('form')!.requestSubmit();
      await host.updateComplete;
      parent.querySelector('section')!.append(host);
      await host.updateComplete;
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(fetches).to.equal(1);
      expect(signal?.aborted).to.equal(false);
      expect(root.querySelector('[aria-expanded="true"]') !== null).to.equal(true);
    } finally { window.fetch = original; }
  });

  it('listens for fragment changes only while a hash prefix is set', async () => {
    await fixture(html`<lr-openapi-viewer></lr-openapi-viewer>`);
    const original = window.addEventListener;
    const added: string[] = [];
    window.addEventListener = function (this: Window, type: string, ...rest: unknown[]) {
      added.push(type);
      return (original as (...args: unknown[]) => void).call(this, type, ...rest);
    } as unknown as typeof window.addEventListener;
    try {
      const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
      expect(added.filter(type => type === 'hashchange')).to.deep.equal([]);
      host.hashPrefix = 'reference';
      await host.updateComplete;
      expect(added.filter(type => type === 'hashchange')).to.deep.equal(['hashchange']);
    } finally { window.addEventListener = original; }
  });
});

describe('OpenAPI field editing assistance', () => {
  it('turns spelling, autocorrection and capitalization off on machine-value fields', async () => {
    const doc = { openapi: '3.1.0', paths: { '/books/{id}': { post: {
      parameters: [{ in: 'path', name: 'id', required: true }], requestBody: { required: true },
    } } } };
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${doc}
      .operationFetcher=${() => new Response('')}></lr-openapi-viewer>`);
    const root = host.shadowRoot!;
    root.querySelector('button')!.click();
    await host.updateComplete;
    const fields = [root.querySelector('input[type="search"]')!, root.querySelector('form input')!, root.querySelector('form textarea')!];
    for (const field of fields) {
      expect(field.getAttribute('spellcheck'), field.localName).to.equal('false');
      expect(field.getAttribute('autocorrect'), field.localName).to.equal('off');
      expect(field.getAttribute('autocapitalize'), field.localName).to.equal('off');
    }
  });

  it('guards ownerDocument access during SSR spec assignment and hash binding', async () => {
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer></lr-openapi-viewer>`);
    Object.defineProperty(host, 'ownerDocument', { configurable: true, get: () => undefined });
    try {
      expect(() => {
        host.hashPrefix = 'api';
        host.spec = spec;
      }).to.not.throw();
    } finally {
      Reflect.deleteProperty(host, 'ownerDocument');
    }
  });
});
