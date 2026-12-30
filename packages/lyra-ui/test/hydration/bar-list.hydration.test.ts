import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, nextFrame, waitUntil } from '@open-wc/testing';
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

it('moves a focus that is older than the scripts to a neighbor when its row goes', async () => {
  const items = [{ key: 'a', label: 'A', value: 3 }, { key: 'b', label: 'B', value: 2 }, { key: 'c', label: 'C', value: 1 }];
  const list = await ssrFixture<LyraBarList>(html`<lr-bar-list selectable .items=${items}></lr-bar-list>`, {
    // The fixture draws a second list for comparison, which has no focus.
    afterHydrate: (page) => { page.querySelector('lr-bar-list')!.shadowRoot!.querySelectorAll('button')[1]!.focus(); },
  });
  const buttons = (): NodeListOf<HTMLElement> => list.shadowRoot!.querySelectorAll('button');
  await waitUntil(() => list.shadowRoot!.activeElement === buttons()[1], 'the served focus');
  list.items = [items[0]!, items[2]!];
  await list.updateComplete;
  await nextFrame();
  await waitUntil(() => list.shadowRoot!.activeElement === buttons()[1] && buttons()[1]!.closest('li')!.textContent!.includes('C'), 'the focus is on the neighbor');
});
