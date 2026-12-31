import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraLiteChart } from '../../src/components/lr-lite-chart.js';

it('keeps composeStyleGroup SSR <style> output and hydration intact for lr-lite-chart', async () => {
  const template = html`<lr-lite-chart .labels=${['A', 'B']} .datasets=${[{ label: 'S1', data: [3, 7] }]}></lr-lite-chart>`;
  const served = await ssrStaticDocument(template);
  const servedCss = served.querySelector('lr-lite-chart')!.shadowRoot!.querySelector('style')!.textContent ?? '';
  expect(servedCss).to.match(/\[part=['"]?base['"]?\]/);
  expect(servedCss).to.match(/\[part~=['"]?legend-item['"]?\]/);
  expect(servedCss).to.match(/\[part=['"]?data-table-toggle['"]?\]/);
  expect(servedCss).to.match(/\[part=['"]?reset-zoom-button['"]?\]/);

  const hydrated = await ssrFixture<LyraLiteChart>(template);
  expect(hydrated.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(2);
});
