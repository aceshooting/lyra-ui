import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraDocumentPreview } from './document-preview.class.js';
import '../../lr-document-preview.js';

const IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

it('paints at most 100 regions and always includes the active one', async () => {
  const el = await fixture<LyraDocumentPreview>(html`<lr-document-preview mime-type="image/gif" src=${IMAGE}></lr-document-preview>`);
  el.highlights = Array.from({ length: 150 }, (_, index) => ({
    id: `region-${index}`, anchor: { kind: 'region', rect: { x: index % 50, y: index % 40, width: 2, height: 2 } },
  }));
  const ids = () => [...el.shadowRoot!.querySelectorAll('[part~="region-highlight"]')].map(region => region.getAttribute('data-id'));
  await waitUntil(() => ids().length === 100);
  expect(ids().at(-1)).to.equal('region-99');
  el.activeHighlightId = 'region-149';
  await el.updateComplete;
  expect([ids().length, ids().at(-1)]).to.deep.equal([100, 'region-149']);
  el.activeHighlightId = 'region-3';
  await el.updateComplete;
  expect(ids().at(-1)).to.equal('region-99');
});
