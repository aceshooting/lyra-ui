import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraTable } from '../../src/components/lr-table.js';

it('serves wrapped rows with native headings and keeps their editors through hydration', async () => {
  const template = html`<lr-table aria-label="Accounts" stack="always" stack-layout="wrap"
    .columns=${[
      { key: 'name', label: 'Name', rowHeader: true, stackSpan: 'full', editTrigger: 'always' },
      { key: 'score', label: 'Score', stackLabel: false, editTrigger: 'always' },
    ]} .rows=${[{ name: 'Ada', score: '42' }]}></lr-table>`;
  const served = await ssrStaticDocument(template);
  const root = served.querySelector('lr-table')!.shadowRoot!;
  expect(root.querySelector('[scope="row"]')!.hasAttribute('data-stack-full')).to.equal(true);
  expect(root.querySelectorAll('[part="cell-label"]').length).to.equal(1);
  const el = await ssrFixture<LyraTable>(template);
  expect(el.shadowRoot!.querySelector('input')!.value).to.equal('Ada');
  el.stackLayout = 'lines';
  await el.updateComplete;
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="row"]')!).display).to.equal('block');
});
