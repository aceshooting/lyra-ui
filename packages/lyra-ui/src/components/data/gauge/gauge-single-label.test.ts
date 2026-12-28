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

it('restores the resting value once a gauge changed while hidden is shown again', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size:200px">
    <lr-gauge value="40" value-text="A deliberately long descriptive measurement of the current load"></lr-gauge></div>`);
  const el = wrapper.querySelector<LyraGauge>('lr-gauge')!;
  const value = (): Element => el.shadowRoot!.querySelector('[part="value"]')!;
  await waitUntil(() => value().hasAttribute('data-compact'));
  for (const [valueText, number] of [['40%', 40], ['', NaN]] as const) {
    wrapper.style.display = 'none';
    el.valueText = valueText;
    el.value = number;
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    wrapper.style.display = '';
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await el.updateComplete;
    expect(value().textContent).to.equal(valueText);
    expect(value().hasAttribute('data-compact')).to.equal(false);
    el.valueText = 'A deliberately long descriptive measurement of the current load';
    await waitUntil(() => value().hasAttribute('data-compact'));
  }
});

it('leaves fitting captions alone for an observer entry that reports only contentRect', async () => {
  const native = window.ResizeObserver;
  let deliver = (_target: Element): void => {};
  class RectOnlyObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      deliver = (target) => callback([{ target, contentRect: new DOMRect(0, 0, 600, 20) } as unknown as ResizeObserverEntry], this);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  window.ResizeObserver = RectOnlyObserver;
  try {
    const el = await fixture<LyraGauge>(html`<lr-gauge shape="linear" value="4" label="Heat transfer capacity"
      style="inline-size:600px"></lr-gauge>`);
    const label = (): string => el.shadowRoot!.querySelector('[part="label"]')!.textContent!;
    expect(label()).to.equal('Heat transfer capacity');
    deliver(el);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(label()).to.equal('Heat transfer capacity');
    el.remove();
  } finally {
    window.ResizeObserver = native;
  }
});

it('takes over the role, name and text a server render wrote without treating them as authored', async () => {
  const el = document.createElement('lr-gauge');
  el.attachShadow({ mode: 'open' });
  for (const [name, value] of [
    ['role', 'img'], ['aria-label', 'Load: offline'],
    ['data-lr-gauge-generated-role', 'img'], ['data-lr-gauge-generated-aria-label', 'Load: offline'],
    ['data-lr-gauge-generated-aria-description', 'Uncertain'],
    ['data-lr-gauge-generated-aria-description-author', 'Pump 3'], ['aria-description', 'Uncertain'],
  ] as const) el.setAttribute(name, value);
  el.label = 'Load';
  el.valueText = 'offline';
  el.value = NaN;
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(el.getAttribute('aria-description')).to.equal('Pump 3');
    expect(el.hasAttribute('data-lr-gauge-generated-aria-description')).to.equal(false);
    expect(el.hasAttribute('data-lr-gauge-generated-aria-description-author')).to.equal(false);
    el.value = 40;
    el.label = 'Pressure';
    await el.updateComplete;
    expect(el.getAttribute('role')).to.equal('meter');
    expect(el.getAttribute('aria-label')).to.equal('Pressure');
  } finally {
    el.remove();
  }
});

it('describes an uncertain gauge without a reading or reference marks by the uncertainty alone', async () => {
  const el = await fixture<LyraGauge>(html`<lr-gauge label="Load" .value=${NaN} uncertain></lr-gauge>`);
  const described = el.getAttribute('aria-description') ?? '';
  expect(described.trim()).to.not.equal('');
  el.uncertain = false;
  await el.updateComplete;
  expect(el.hasAttribute('aria-description')).to.equal(false);
});
