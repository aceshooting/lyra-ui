import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraCategoryBar, LyraCategoryBarValueFormatter } from '../../src/components/lr-category-bar.js';

it('preserves the marker range through hydration and formats each role on update', async () => {
  const format: LyraCategoryBarValueFormatter = (value, role) => String(role === 'end' ? value - 1 : value);
  const template = html`
    <lr-category-bar marker="8" with-labels .values=${[8, 4]}></lr-category-bar>
  `;
  const server = await ssrStaticDocument(template);
  const bar = await ssrFixture<LyraCategoryBar>(template);
  for (const root of [server.querySelector('lr-category-bar')!.shadowRoot!, bar.shadowRoot!]) {
    expect(root.querySelector('[part="description"]')?.textContent?.trim()).to.include('8 to 12');
    expect([...root.querySelectorAll('[part="range-label"]')].map((label) => label.textContent?.trim()))
      .to.deep.equal(['0', '8', '12']);
  }
  bar.valueFormatter = format;
  await bar.updateComplete;
  const root = bar.shadowRoot!;
  expect(root.querySelector('[part="description"]')?.textContent?.trim()).to.include('8 to 11');
  expect([...root.querySelectorAll('[part="range-label"]')].map((label) => label.textContent?.trim()))
    .to.deep.equal(['0', '8', '12']);
});

it('hydrates labelled comparison points on an offset scale', async () => {
  const bar = await ssrFixture<LyraCategoryBar>(html`<lr-category-bar min="100" with-labels
    .values=${[20, 80]} .markers=${[{ label: 'Actual', value: 120 }]}></lr-category-bar>`);
  expect(bar.shadowRoot!.querySelector('[part="marker-legend"]')?.textContent).to.include('Actual: 120');
  expect(bar.shadowRoot!.querySelector('[part="description"]')?.textContent).to.include('120 to 200');
});
