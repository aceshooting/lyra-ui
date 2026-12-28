import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraGauge } from '../../src/components/lr-gauge.js';

it('hydrates linear marks and recomputes the generated value text as the reading changes', async () => {
  const gauge = await ssrFixture<LyraGauge>(html`<lr-gauge shape="linear" label="Reading"
    value="14" target="17" target-kind="floor" with-thresholds
    .thresholds=${[{ at: 10, variant: 'warning' }]}></lr-gauge>`);
  expect(gauge.shadowRoot!.querySelectorAll('[part="threshold"]').length).to.equal(1);
  expect(gauge.shadowRoot!.querySelectorAll('[part="target"]').length).to.equal(1);
  expect(gauge.getAttribute('aria-valuetext')).to.equal('14, Target: at least 17, Thresholds: 10');

  gauge.value = 16;
  await gauge.updateComplete;
  expect(gauge.getAttribute('aria-valuetext')).to.equal('16, Target: at least 17, Thresholds: 10');
});

it('preserves authored roles and names while generated ones follow the hydrated gauge', async () => {
  const authored = await ssrFixture<LyraGauge>(html`<lr-gauge value="50" label="CPU" role="img" aria-label="CPU"></lr-gauge>`);
  const generated = await ssrFixture<LyraGauge>(html`<lr-gauge value="50" label="CPU"></lr-gauge>`);
  authored.label = 'Memory';
  generated.label = 'Memory';
  generated.value = NaN;
  await Promise.all([authored.updateComplete, generated.updateComplete]);
  expect(authored.getAttribute('role')).to.equal('img');
  expect(authored.getAttribute('aria-label')).to.equal('CPU');
  expect(generated.getAttribute('role')).to.equal('img');
  expect(generated.getAttribute('aria-label')).to.equal('Memory');
});

it('keeps the authored value text and updates the generated description after hydration', async () => {
  const gauge = await ssrFixture<LyraGauge>(html`<lr-gauge shape="linear" label="Reading"
    value="14" aria-valuetext="14, Target: 17" target="17"></lr-gauge>`);
  expect(gauge.getAttribute('aria-valuetext')).to.equal('14, Target: 17');
  expect(gauge.getAttribute('aria-description')).to.equal('Target: 17');

  gauge.target = 18;
  await gauge.updateComplete;
  expect(gauge.getAttribute('aria-valuetext')).to.equal('14, Target: 17');
  expect(gauge.getAttribute('aria-description')).to.equal('Target: 18');
});

it('hydrates uncertainty and restores the authored reading when certainty changes', async () => {
  const gauge = await ssrFixture<LyraGauge>(html`<lr-gauge shape="linear" label="Reading"
    value="14" aria-valuetext="Fourteen degrees" uncertain></lr-gauge>`);
  expect(gauge.getAttribute('aria-valuetext')).to.equal('Fourteen degrees, Uncertain');
  expect(gauge.shadowRoot!.querySelectorAll('pattern').length).to.equal(1);

  gauge.uncertain = false;
  await gauge.updateComplete;
  expect(gauge.getAttribute('aria-valuetext')).to.equal('Fourteen degrees');
  expect(gauge.shadowRoot!.querySelectorAll('pattern').length).to.equal(0);
});

it('fits the ring caption after hydration and preserves its full accessible name', async () => {
  const name = 'Wärmeübertragungsleistung';
  const gauge = await ssrFixture<LyraGauge>(html`<lr-gauge shape="ring" value="72"
    .label=${name} style="inline-size: 154px"></lr-gauge>`);
  const caption = gauge.shadowRoot!.querySelector<SVGTextElement>('[part="label"]')!;
  await waitUntil(() => {
    const { x, y, width, height } = caption.getBBox();
    return Math.hypot(
      Math.max(Math.abs(x - 50), Math.abs(x + width - 50)),
      Math.max(Math.abs(y - 50), Math.abs(y + height - 50)),
    ) < 35;
  });
  expect(caption.textContent).to.match(/^.+…$/u);
  expect(gauge.getAttribute('aria-label')).to.equal(name);
  expect(gauge.shadowRoot!.querySelector('title')?.textContent).to.include(name);
});
