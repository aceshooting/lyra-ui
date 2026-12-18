import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer } from '../../lr-openapi-viewer.js';
import { stubFetch } from '../../../../test/xml-viewer-fixtures.js';
import { sinkTexts } from '../../../../test/announcements.js';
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
});
