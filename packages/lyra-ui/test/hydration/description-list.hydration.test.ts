import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraDescriptionList } from '../../src/components/lr-description-list.js';

it('serves native term and description pairs and updates them after hydration', async () => {
  const template = html`
    <lr-description-list lang="fr" .items=${[{ label: 'Area', value: 12.5 }]}>
    </lr-description-list>
  `;
  const server = await ssrStaticDocument(template);
  const list = server.querySelector('lr-description-list')!.shadowRoot!.querySelector('dl')!;
  expect(list.querySelector('dt')?.textContent).to.equal('Area');
  expect(list.querySelector('dd')?.textContent).to.equal('12,5');

  const element = await ssrFixture<LyraDescriptionList>(template);
  element.items = [{ label: 'Rooms', value: 3 }];
  await element.updateComplete;
  const hydrated = element.shadowRoot!.querySelector('dl')!;
  expect(hydrated.querySelector('dt')?.textContent).to.equal('Rooms');
  expect(hydrated.querySelector('dd')?.textContent).to.equal('3');
});

it('resolves slotted rich terms over item data after hydration', async () => {
  const template = html`<lr-description-list .items=${[{ label: 'Fallback', value: 1 }]}>
    <dt>Status</dt><dd><strong>Available</strong></dd></lr-description-list>`;
  const doc = await ssrStaticDocument(template);
  expect(doc.querySelector('lr-description-list')!.shadowRoot!.querySelector('dt')?.textContent).to.equal('Fallback');
  const list = await ssrFixture<LyraDescriptionList>(template, {
    allowReplacedServerNodes: 'The assigned native terms replace the server fallback when slot presence resolves.',
  });
  expect(list.shadowRoot!.querySelectorAll('[part="label"]').length).to.equal(0);
  expect(list.shadowRoot!.querySelector('slot')!.assignedElements().map(node => node.textContent)).to.deep.equal(['Status', 'Available']);
});
