import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraTimeInput } from '../../src/components/lr-time-input.js';

it('adopts the empty Time Input footer slot', async () => {
  const field = await ssrFixture<LyraTimeInput>(html`<lr-time-input value="09:30"></lr-time-input>`);
  expect(field.shadowRoot?.querySelectorAll('slot[name="footer"]').length).to.equal(1);
});

it('keeps the hydrated Time Input footer slot when its Now action becomes available', async () => {
  const field = await ssrFixture<LyraTimeInput>(html`
    <lr-time-input with-now>
      <button slot="footer" type="button">Custom action</button>
    </lr-time-input>
  `);
  const root = field.shadowRoot!;
  const slot = root.querySelector<HTMLSlotElement>('slot[name="footer"]')!;
  expect(slot.assignedElements().map(element => element.textContent)).to.deep.equal(['Custom action']);
  expect(root.querySelector('[part="now-button"]') === null).to.equal(true);

  field.querySelector('[slot="footer"]')!.remove();
  await waitUntil(() => root.querySelector('[part="now-button"]') !== null);
  expect(root.querySelector('slot[name="footer"]') === slot).to.equal(true);

  const changed = oneEvent(field, 'lr-change');
  root.querySelector<HTMLButtonElement>('[part="now-button"]')!.click();
  const event = await changed as CustomEvent<{ value: string }>;
  expect(field.value).to.match(/^\d{2}:\d{2}$/u);
  expect(event.detail.value).to.equal(field.value);
});
