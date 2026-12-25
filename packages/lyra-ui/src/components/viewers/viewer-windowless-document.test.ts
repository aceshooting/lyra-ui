import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { withClipboard } from '../../../test/clipboard.js';
import '../lr-document-viewer.js';
import '../lr-geojson-viewer.js';
import '../lr-openapi-viewer.js';
import '../lr-xml-viewer.js';
import { createDocumentRendererRegistry } from './document-viewer/registry.js';

type Viewer = HTMLElement & { updateComplete: Promise<unknown>; requestUpdate(): void };

const spec = { openapi: '3.1.0', paths: Object.fromEntries([0, 1, 2].map(index => [`/p${index}`, { get: { tags: [`Tag ${index}`], summary: `Operation ${index}` } }])) };
const registry = createDocumentRendererRegistry([['text/x-links', { render: () => html`<a class="web" href="https://example.test/guide">Guide</a>` }]]);
const point = { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { name: 'Depot' } };

/** Moves `el` into a document that has no window, as an editor or a template does. */
async function detachWindow(el: Viewer): Promise<void> {
  const owner = document.implementation.createHTMLDocument('No window');
  owner.body.append(owner.adoptNode(el));
  expect(el.ownerDocument.defaultView).to.equal(null);
  await el.updateComplete;
}
async function open(template: TemplateResult, ready: (root: ShadowRoot) => unknown): Promise<{ el: Viewer; home: HTMLElement; root: ShadowRoot }> {
  const home = await fixture<HTMLElement>(html`<div>${template}</div>`);
  const el = home.firstElementChild as Viewer;
  await waitUntil(() => ready(el.shadowRoot!), 'viewer ready', { timeout: 5000 });
  return { el, home, root: el.shadowRoot! };
}

describe('viewers in a document without a window', () => {
  it('OpenAPI: opens an operation from the navigation and keeps it open back in the page', async () => {
    const { el, home, root } = await open(html`<lr-openapi-viewer with-navigation .spec=${spec}></lr-openapi-viewer>`, r => r.querySelector('[part="nav-item"]'));
    await detachWindow(el);
    (el as unknown as { spec: unknown }).spec = { ...spec };
    await el.updateComplete;
    root.querySelector<HTMLButtonElement>('[data-operation="GET /p1"] > button')!.click();
    await el.updateComplete;
    expect(root.querySelectorAll('[part="operation"]').length).to.equal(1);
    home.append(document.adoptNode(el));
    await el.updateComplete;
    expect(root.querySelector('[data-operation="GET /p1"] > button')!.getAttribute('aria-expanded')).to.equal('true');
  });

  it('XML: copies nothing without a window and copies again once it has one', async () => {
    const { el, home, root } = await open(html`<lr-xml-viewer copyable .xml=${'<root><item>One</item></root>'}></lr-xml-viewer>`, r => r.querySelector('[part="copy-button"]'));
    const written: string[] = [];
    await withClipboard({ writeText: (text: string) => { written.push(text); return Promise.resolve(); } }, async () => {
      await detachWindow(el);
      root.querySelector<HTMLButtonElement>('[part="copy-button"]')!.click();
      await el.updateComplete;
      expect(written.length).to.equal(0);
      home.append(document.adoptNode(el));
      await el.updateComplete;
      root.querySelector<HTMLButtonElement>('[part="copy-button"]')!.click();
      await waitUntil(() => written.length === 1);
    });
    expect(written[0]).to.include('<item>One</item>');
  });

  it('documents: still reports a link inside the rendered document', async () => {
    const { el, root } = await open(html`<lr-document-viewer inline name="a" mime-type="text/x-links" src="https://example.test/a" .registry=${registry}></lr-document-viewer>`,
      r => r.querySelector('.web'));
    await detachWindow(el);
    const hrefs: string[] = [];
    el.addEventListener('lr-link-activate', event => { hrefs.push((event as CustomEvent<{ href: string }>).detail.href); });
    await waitUntil(() => root.querySelector('.web'));
    root.querySelector('.web')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
    expect(hrefs).to.deep.equal(['https://example.test/guide']);
  });

  it('GeoJSON: takes data given without a window once it is back in the page', async () => {
    const { el, home, root } = await open(html`<lr-geojson-viewer></lr-geojson-viewer>`, r => r.firstElementChild);
    await detachWindow(el);
    const errors: Event[] = [];
    el.addEventListener('lr-render-error', event => { errors.push(event); });
    (el as unknown as { data: unknown }).data = point;
    await el.updateComplete;
    expect(root.querySelector('[part="metadata"]') === null).to.equal(true);
    home.append(document.adoptNode(el));
    await el.updateComplete;
    await waitUntil(() => root.textContent!.includes('Depot'), 'data shown', { timeout: 5000 });
    expect(errors.length).to.equal(0);
  });
});
