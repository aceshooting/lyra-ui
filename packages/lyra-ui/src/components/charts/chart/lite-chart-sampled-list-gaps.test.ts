import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';

it('names missing categories in the shortened hidden list of a dense chart', async () => {
  const labels = Array.from({ length: 3_000 }, (_, index) => `Day ${index}`);
  const el = await fixture<LyraLiteChart>(html`<lr-lite-chart style="width:400px" type="bar" label="Load" .labels=${labels}
    .datasets=${[{ label: 'Load', data: labels.map((_, index) => index % 5) }]} .missingCategories=${labels}></lr-lite-chart>`);
  await el.updateComplete;
  const items = [...el.shadowRoot!.querySelectorAll('li')].map(item => item.textContent!.trim());
  expect(items.length).to.be.greaterThan(10).and.lessThan(100);
  expect(items[0]).to.contain('Day 0');
  expect(items.every(item => /Day \d+/.test(item))).to.equal(true);
});
