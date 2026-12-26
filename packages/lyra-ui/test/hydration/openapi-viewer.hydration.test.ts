import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraOpenapiViewer } from '../../src/components/lr-openapi-viewer.js';

const specification = { openapi: '3.1.0', paths: { '/books': { get: { summary: 'List titles' } } } };

it('serves inline operations in declarative shadow DOM and expands them after hydration', async () => {
  const template = html`<lr-openapi-viewer .spec=${specification}></lr-openapi-viewer>`;
  const doc = await ssrStaticDocument(template);
  const server = doc.querySelector('lr-openapi-viewer')!.shadowRoot!;
  expect(server.querySelector('button')?.textContent).to.include('GET /books');
  const viewer = await ssrFixture<LyraOpenapiViewer>(template);
  viewer.shadowRoot!.querySelector('button')!.click();
  await viewer.updateComplete;
  expect(viewer.shadowRoot!.querySelector('[aria-expanded="true"]')?.textContent).to.include('List titles');
});

it('serves a loading state for a URL and resolves the operation list in the browser', async () => {
  const src = 'data:application/json,' + encodeURIComponent(JSON.stringify(specification));
  const template = html`<lr-openapi-viewer src=${src}></lr-openapi-viewer>`;
  const doc = await ssrStaticDocument(template);
  const server = doc.querySelector('lr-openapi-viewer')!.shadowRoot!;
  expect(server.querySelector('[part="base"]')?.getAttribute('aria-busy')).to.equal('true');
  expect(server.querySelectorAll('button').length).to.equal(0);
  const viewer = await ssrFixture<LyraOpenapiViewer>(template, {
    allowReplacedServerNodes: 'The browser replaces the loading indicator with fetched operations.',
    skipClientRenderComparison: 'The independent fetches can complete in different frames.',
  });
  await waitUntil(() => viewer.shadowRoot?.querySelector('button')?.textContent?.includes('List titles'));
});

it('applies the server-rendered byte limit when the browser loads a URL', async () => {
  const src = 'data:application/json,' + encodeURIComponent(JSON.stringify(specification));
  const template = html`<lr-openapi-viewer max-bytes="12" src=${src}></lr-openapi-viewer>`;
  const viewer = await ssrFixture<LyraOpenapiViewer>(template, {
    allowReplacedServerNodes: 'The browser replaces the loading indicator with a size refusal.',
    skipClientRenderComparison: 'The independent fetches can complete in different frames.',
  });
  await waitUntil(() => !!viewer.shadowRoot?.querySelector('[part="error"]'));
  expect(viewer.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('This document is too large to preview.');
  viewer.maxBytes = 1024;
  await waitUntil(() => viewer.shadowRoot?.querySelector('button')?.textContent?.includes('List titles'));
});

it('serves the same content whether or not the navigation code is loaded, and adds the navigation after hydration', async () => {
  const template = html`<lr-openapi-viewer with-navigation .spec=${specification}></lr-openapi-viewer>`;
  const markup = async () => (await ssrStaticDocument(template)).querySelector('lr-openapi-viewer')!.shadowRoot!.querySelectorAll('[part="navigation"]').length;
  expect(await markup()).to.equal(0);
  for (let round = 0; round < 2; round++) {
    const viewer = await ssrFixture<LyraOpenapiViewer>(template, {
      skipClientRenderComparison: 'The navigation is added by the update after hydration.',
    });
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="navigation"]') !== null, `navigation, round ${round}`);
  }
  expect(await markup(), 'after the navigation code was used').to.equal(0);
});
