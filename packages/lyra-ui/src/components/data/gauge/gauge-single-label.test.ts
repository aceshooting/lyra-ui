import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-gauge.js';
import type { LyraGauge } from '../../lr-gauge.js';

it('preserves the complete tooltip when only the value or label is present', async () => {
  const full = 'A deliberately long descriptive measurement '.repeat(5).trim();
  for (const shape of ['radial', 'ring', 'linear'] as const) {
    const element = await fixture<LyraGauge>(html`<lr-gauge shape=${shape} .valueText=${full}></lr-gauge>`);
    expect(element.shadowRoot!.querySelector('svg title')?.textContent).to.equal(full);
    element.valueText = '';
    element.value = NaN;
    element.label = full;
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('svg title')?.textContent).to.equal(full);
  }
});

it('uses the localized default name for a whitespace-only label', async () => {
  const names: string[] = [];
  for (const shape of ['radial', 'linear'] as const) {
    const element = await fixture<LyraGauge>(html`<lr-gauge shape=${shape} value="40" label="   "></lr-gauge>`);
    names.push(element.getAttribute('aria-label') ?? '');
  }
  expect(names.filter((name) => name.trim() === '')).to.deep.equal([]);
  const reference = await fixture<LyraGauge>(html`<lr-gauge value="40"></lr-gauge>`);
  expect(names[0]).to.equal(reference.getAttribute('aria-label'));
});

it('refits resting captions when the track grows again and copes without layout or text metrics', async () => {
  const frames = async (): Promise<void> => {
    for (let index = 0; index < 3; index += 1) await new Promise((resolve) => requestAnimationFrame(resolve));
  };
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size:320px">
    <lr-gauge shape="linear" value="72" label="Heat transfer capacity of the primary exchanger" value-text="72 percent of capacity"
      style="inline-size:100%"></lr-gauge></div>`);
  const el = wrapper.querySelector<LyraGauge>('lr-gauge')!;
  const caption = (): string => el.shadowRoot!.querySelector('[part="label"]')!.textContent!;
  await frames();
  wrapper.style.inlineSize = '90px';
  await frames();
  wrapper.style.inlineSize = '900px';
  await waitUntil(() => caption() === 'Heat transfer capacity of the primary exchanger');
  el.label = '';
  el.withoutValue = true;
  await el.updateComplete;
  el.label = 'Load';
  el.withoutValue = false;
  el.value = 40;
  await frames();
  wrapper.style.display = 'none';
  el.shape = 'ring';
  await el.updateComplete;
  await frames();
  wrapper.style.display = '';
  const geometry = Object.getOwnPropertyDescriptor(SVGGraphicsElement.prototype, 'getBBox')!;
  Object.defineProperty(SVGGraphicsElement.prototype, 'getBBox', { ...geometry, value: undefined });
  try {
    el.label = 'Pressure';
    wrapper.style.inlineSize = '200px';
    await el.updateComplete;
    await frames();
  } finally {
    Object.defineProperty(SVGGraphicsElement.prototype, 'getBBox', geometry);
  }
  el.thresholds = [{ at: 10, variant: 'danger' }];
  el.shape = 'radial';
  el.value = 100;
  await el.updateComplete;
  el.remove();
  await frames();
  expect(el.isConnected).to.equal(false);
});
