import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer } from '../../lr-openapi-viewer.js';
import { MAX_SCHEMA_PARTS, SCHEMA_PART_NODES } from './openapi-schema-pages.js';

type Rendered = HTMLElement & { updateComplete: Promise<unknown> };

async function open(doc: object, path: string): Promise<ShadowRoot> {
  const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${{ openapi: '3.1.0', ...doc }}></lr-openapi-viewer>`);
  const root = host.shadowRoot!;
  root.querySelector<HTMLButtonElement>(`[data-operation="${path}"] > button`)!.click();
  await host.updateComplete;
  return root;
}
const text = (root: ParentNode, part: string): string | undefined =>
  root.querySelector(`[part="${part}"]`)?.textContent?.replaceAll(/\s+/g, ' ').trim();

describe('OpenAPI security', () => {
  const doc = {
    security: [{ key: [] }],
    components: {
      securitySchemes: {
        key: { type: 'apiKey', in: 'header', name: 'X-Key' },
        jwt: { $ref: '#/components/x-jwt' },
        login: { type: 'oauth2', flows: {} },
      },
      'x-jwt': { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    paths: {
      '/inherited': { get: {} },
      '/none': { get: { security: [] } },
      '/any': { get: { security: [{ login: ['read', 'write'], jwt: [] }, { missing: [] }, {}] } },
      '/broken': { get: { security: ['key', null] } },
    },
  };

  it('shows the inherited scheme, an explicit none, and alternatives of combined schemes', async () => {
    expect(text(await open(doc, 'GET /inherited'), 'security')).to.equal('security key apiKey header X-Key');
    expect(text(await open(doc, 'GET /none'), 'security')).to.equal('security No authorization required');
    const any = await open(doc, 'GET /any');
    expect(text(any, 'security')).to.include('One of these is required:');
    const items = [...any.querySelectorAll('[part="security"] li')].map(item => item.textContent?.replaceAll(/[\u2066\u2069]/g, ''));
    expect(items).to.deep.equal(['login oauth2 Scopes: read, write + jwt http bearer JWT', 'missing', 'No authorization required']);
    await expect(any.host).to.be.accessible();
  });

  it('never reads an unusable or absent requirement as open access', async () => {
    expect(text(await open(doc, 'GET /broken'), 'security')).to.equal(undefined);
    expect(text(await open({ paths: { '/a': { get: {} } } }, 'GET /a'), 'security')).to.equal(undefined);
  });
});

describe('OpenAPI descriptions and response headers', () => {
  it('lists referenced response headers with their schema and description', async () => {
    const root = await open({
      components: { headers: { Rate: { description: 'Calls left', required: true, schema: { $ref: '#/components/schemas/Count' } } }, schemas: { Count: { type: 'integer' } } },
      paths: { '/a': { get: { responses: { '200': { headers: { 'X-Rate': { $ref: '#/components/headers/Rate' }, 'X-Page': { content: { 'text/plain': { schema: { type: 'string' } } } } } } } } } },
    }, 'GET /a');
    expect(text(root, 'headers')).to.equal('headers X-Rate Required Calls left X-Page');
    // Each schema is a landmark, so each has its own name.
    expect([...root.querySelectorAll('lr-json-schema-viewer')].map(view => view.label)).to.deep.equal(['responses / 200 / headers / X-Rate', 'responses / 200 / headers / X-Page']);
    expect([...root.querySelectorAll('[part="headers"] lr-json-schema-viewer')].map(view => (view as unknown as { schema: { type: string } }).schema.type))
      .to.deep.equal(['integer', 'string']);
  });

  it('renders Markdown descriptions sanitized and plain ones without a Markdown view', async () => {
    const root = await open({
      tags: [{ name: 'Books', description: 'All **books**' }, { name: 'Plain', description: 'Nothing special' }],
      paths: {
        '/a': { get: { tags: ['Books'], description: 'See `code` <img alt="Cover" src="data:," onerror="window.__openapi=1">',
          parameters: [{ name: 'q', in: 'query', description: 'A *term*' }, { name: 'r', in: 'query', description: 'Plain words' }],
          responses: { '200': { description: 'Some [link](javascript:alert(1))' } } } },
        '/b': { get: { tags: ['Plain'] } },
      },
    }, 'GET /a');
    const host = root.host as LyraOpenapiViewer;
    await waitUntil(() => customElements.get('lr-markdown-core') !== undefined);
    await host.updateComplete;
    const views = [...root.querySelectorAll<Rendered>('lr-markdown-core')];
    await Promise.all(views.map(view => view.updateComplete));
    expect(views.length).to.equal(4);
    await waitUntil(() => views.every(view => view.shadowRoot!.querySelector('strong, code, em, a, p')));
    expect(views[0]!.shadowRoot!.querySelector('strong')?.textContent).to.equal('books');
    expect(views.some(view => view.shadowRoot!.querySelector('[onerror], a[href^="javascript"]') !== null)).to.equal(false);
    expect((window as unknown as { __openapi?: number }).__openapi).to.equal(undefined);
    expect([...root.querySelectorAll('[part="tag-description"]')].at(1)?.textContent?.trim()).to.equal('Nothing special');
    expect(root.querySelector('[part="operation"]')!.textContent).to.include('Plain words');
    // A tag description sits above the operations of its tag.
    expect(root.querySelector('.tag-section')!.children[1]?.getAttribute('part')).to.equal('tag-description');
    await expect(host).to.be.accessible();
  });
});

describe('OpenAPI large schemas', () => {
  const large = (count: number) => ({
    components: { schemas: { Leaf: { type: 'integer' } } },
    paths: { '/a': { get: { responses: { '200': { content: { 'application/json': { schema: {
      type: 'object', required: ['f0', `f${count - 1}`],
      properties: Object.fromEntries(Array.from({ length: count }, (_, index) => ['f' + index, { $ref: '#/components/schemas/Leaf' }])),
    } } } } } } } },
  });
  const views = (root: ShadowRoot) => [...root.querySelectorAll<Rendered & { schema: { properties: Record<string, { type?: string }> } }>('lr-json-schema-viewer')];

  it('shows every node of a schema over one view, part by part, keeping keyboard focus', async () => {
    const count = SCHEMA_PART_NODES * 2 + 40;
    const root = await open(large(count), 'GET /a');
    const host = root.host as LyraOpenapiViewer;
    const more = () => root.querySelector<HTMLButtonElement>('[part="schema-more"]');
    expect(views(root).length).to.equal(1);
    for (let part = 2; part <= 3; part++) {
      more()!.focus();
      more()!.click();
      await host.updateComplete;
      expect(views(root).length).to.equal(part);
    }
    expect(more() === null).to.equal(true);
    await waitUntil(() => root.activeElement?.className === 'schema-part');
    const shown = views(root).flatMap(view => Object.entries(view.schema.properties));
    expect(shown.map(([name]) => name)).to.deep.equal(Array.from({ length: count }, (_, index) => 'f' + index));
    expect(shown.every(([, node]) => node.type === 'integer')).to.equal(true);
    expect(views(root).some(view => view.shadowRoot!.querySelector('[part="limit"]') !== null)).to.equal(false);
    // Reopening starts from the first part again.
    const toggle = root.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    toggle.click();
    await host.updateComplete;
    toggle.click();
    await host.updateComplete;
    expect(views(root).length).to.equal(1);
  });

  it('leaves the focus alone when the user goes elsewhere before the last part shows', async () => {
    const root = await open(large(SCHEMA_PART_NODES + 10), 'GET /a');
    const other = document.createElement('button');
    root.host.after(other);
    const more = root.querySelector<HTMLButtonElement>('[part="schema-more"]')!;
    more.focus();
    more.click();
    other.focus();
    await waitUntil(() => !more.isConnected);
    await (root.host as LyraOpenapiViewer).updateComplete;
    expect(document.activeElement === other).to.equal(true);
    other.remove();
  });

  it('stays bounded, and leaves a schema that fits as it was', async () => {
    const root = await open(large(SCHEMA_PART_NODES * MAX_SCHEMA_PARTS + 10), 'GET /a');
    for (let part = 1; part < MAX_SCHEMA_PARTS; part++) {
      root.querySelector<HTMLButtonElement>('[part="schema-more"]')!.click();
      await (root.host as LyraOpenapiViewer).updateComplete;
    }
    expect(views(root).length).to.equal(MAX_SCHEMA_PARTS);
    expect(root.querySelector('[part="schema-more"]') === null).to.equal(true);
    const small = await open(large(SCHEMA_PART_NODES - 1), 'GET /a');
    expect(views(small).length).to.equal(1);
    expect(small.querySelector('[part="schema-more"]') === null).to.equal(true);
  }).timeout(20000);
});
