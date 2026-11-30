import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraContextMeter } from '../../src/components/lr-context-meter.js';

it('serves the proportion group and updates its total and legend after hydration', async () => {
  const template = html`<lr-context-meter mode="proportion" unit="trips" with-legend
    .segments=${[{ label: 'Rail', value: 3 }, { label: 'Road', value: 1 }]}></lr-context-meter>`;
  const served = await ssrStaticDocument(template);
  const serverRoot = served.querySelector('lr-context-meter')!.shadowRoot!;
  expect(serverRoot.querySelector('[role="group"]')?.getAttribute('aria-label')).to.equal('4 trips');
  expect(serverRoot.querySelector('[part="legend-percent"]')?.textContent).to.equal('75%');

  const meter = await ssrFixture<LyraContextMeter>(template);
  meter.segments = [{ label: 'Rail', value: 1 }, { label: 'Road', value: 1 }];
  await meter.updateComplete;
  const root = meter.shadowRoot!;
  expect(root.querySelector('[role="group"]')?.getAttribute('aria-label')).to.equal('2 trips');
  expect(root.querySelector('[part="legend-percent"]')?.textContent).to.equal('50%');
  expect(root.querySelectorAll('[role="meter"]').length).to.equal(0);
});
