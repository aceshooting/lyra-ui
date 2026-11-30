import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraBarList } from '../../src/components/lr-bar-list.js';

it('serves selected rows, marker geometry, secondary text and hints, then hydrates selection', async () => {
  const template = html`<lr-bar-list selectable selected="alpha" .items=${[
    { key: 'alpha', label: 'Alpha', value: 10, color: '#247', markerValue: 2, secondary: 'Two provisional', hint: 'Reviewed monthly' },
  ]}></lr-bar-list>`;
  const served = await ssrStaticDocument(template);
  const root = served.querySelector('lr-bar-list')!.shadowRoot!;
  expect(root.querySelector('button')?.getAttribute('aria-pressed')).to.equal('true');
  expect(root.querySelector<HTMLElement>('[part="marker"]')!.style.inlineSize).to.equal('20%');
  expect(root.querySelector('slot')?.textContent).to.equal('Two provisional');
  expect(root.querySelector('details')?.textContent).to.include('Reviewed monthly');
  const list = await ssrFixture<LyraBarList>(template);
  list.shadowRoot!.querySelector('button')!.click();
  await list.updateComplete;
  expect(list.selected).to.equal('');
  expect(list.shadowRoot!.querySelector('button')?.getAttribute('aria-pressed')).to.equal('false');
});
