import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraDocumentViewer } from '../../src/components/lr-document-viewer.js';

it('serves the named inline region and hydrates its fallback preview', async () => {
  const template = html`<lr-document-viewer inline name="Notes"></lr-document-viewer>`;
  const doc = await ssrStaticDocument(template);
  const root = doc.querySelector('lr-document-viewer')!.shadowRoot!;
  expect(root.querySelector('[role="region"]')?.getAttribute('aria-label')).to.equal('Notes');
  expect(root.querySelectorAll('lr-document-preview').length).to.equal(1);
  const viewer = await ssrFixture<LyraDocumentViewer>(template);
  viewer.inline = false;
  await viewer.updateComplete;
  expect(viewer.shadowRoot!.querySelector('lr-dialog')?.hasAttribute('open')).to.equal(false);
});
