import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraBarList } from '../../src/components/lr-bar-list.js';

const hintCode = '/dist/components/data/bar-list/bar-list-hints.js';

it('serves selected rows, marker geometry, secondary text and hints, then hydrates selection', async () => {
  const template = html`<lr-bar-list selectable selected-key="alpha" .items=${[
    { key: 'alpha', label: 'Alpha', value: 10, color: '#247', markerValue: 2, secondary: 'Two provisional', hint: 'Reviewed monthly' },
  ]}></lr-bar-list>`;
  const served = await ssrStaticDocument(template);
  const root = served.querySelector('lr-bar-list')!.shadowRoot!;
  expect(root.querySelector('button')?.getAttribute('aria-pressed')).to.equal('true');
  expect(root.querySelector<HTMLElement>('[part="marker"]')!.style.inlineSize).to.equal('20%');
  expect(root.querySelector('slot[name=secondary-alpha]')?.textContent).to.equal('Two provisional');
  expect(root.querySelector('details')?.textContent).to.include('Reviewed monthly');
  const list = await ssrFixture<LyraBarList>(template);
  list.shadowRoot!.querySelector('button')!.click();
  await list.updateComplete;
  expect(list.selectedKey).to.equal('');
  expect(list.shadowRoot!.querySelector('button')?.getAttribute('aria-pressed')).to.equal('false');
});

it('serves a keyed label and tooltip hint and preserves independent controls after hydration', async () => {
  const template = html`<lr-bar-list selectable hint-mode="tooltip" .items=${[
    { key: 'alpha', label: 'Alpha', value: 10, hint: 'Reviewed monthly' },
  ]}><button slot="label-alpha">First category</button></lr-bar-list>`;
  const served = await ssrStaticDocument(template);
  const root = served.querySelector('lr-bar-list')!.shadowRoot!;
  expect(root.querySelector('slot[name=label-alpha]')?.textContent).to.equal('Alpha');
  expect(root.querySelector('[role="tooltip"]')?.textContent).to.equal('Reviewed monthly');
  // The hint code removes the label's own tab stop. Loaded late, it can reach one of the two compared
  // lists and not yet the other.
  await import(hintCode);
  const list = await ssrFixture<LyraBarList>(template);
  const label = list.querySelector('button')!;
  expect(label.assignedSlot?.name).to.equal('label-alpha');
  label.click();
  expect(list.selectedKey).to.equal('');
  list.shadowRoot!.querySelector('button')!.click();
  expect(list.selectedKey).to.equal('alpha');
});
