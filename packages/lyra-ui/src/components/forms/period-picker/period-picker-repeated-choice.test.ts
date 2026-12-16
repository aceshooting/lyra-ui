import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-period-picker.js';
import type { LyraPeriodPicker } from './period-picker.class.js';

it('offers every granularity for a null list and reports nothing when the current choice is picked again', async () => {
  const el = await fixture<LyraPeriodPicker>(html`<lr-period-picker value="all"></lr-period-picker>`);
  (el as unknown as { granularities: unknown }).granularities = null;
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!.click();
  await el.updateComplete;
  const choices = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-granularity]')];
  expect(choices.length).to.equal(6);
  const events: string[] = [];
  for (const type of ['lr-change-request', 'lr-change', 'change']) el.addEventListener(type, () => { events.push(type); });
  choices.find((choice) => choice.dataset['granularity'] === 'all')!.click();
  await el.updateComplete;
  expect(events).to.deep.equal([]);
  expect(el.value).to.equal('all');
});
