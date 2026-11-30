import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraTodoList } from '../../src/components/lr-todo-list.js';

it('serves the open disclosure and updates the remaining count after hydration', async () => {
  const template = html`<lr-todo-list open .items=${[{ text: 'Read', href: '/read' }]}></lr-todo-list>`;
  const document = await ssrStaticDocument(template);
  const root = document.querySelector('lr-todo-list')!.shadowRoot!;
  expect(root.querySelector('details')?.hasAttribute('open')).to.equal(true);
  expect(root.querySelector('a')?.getAttribute('href')).to.equal('/read');
  const list = await ssrFixture<LyraTodoList>(template);
  list.items = [{ text: 'Read', done: true }];
  await list.updateComplete;
  expect(list.shadowRoot!.querySelector('summary')?.textContent?.trim()).to.equal('0 remaining · 1 in all');
});
