import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer } from '../../lr-openapi-viewer.js';
import { resolveReference } from './openapi-reference.js';
import { viewerHostRole } from '../viewer-semantic-owner.js';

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
  it('exposes a labelled host as a region', async () => {
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer aria-label="Library API" .spec=${spec}></lr-openapi-viewer>`);
    expect(viewerHostRole(host)).to.equal('region');
    const unlabelled = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
    expect(viewerHostRole(unlabelled)).to.equal(null);
    await expect(host).to.be.accessible();
  });
});
