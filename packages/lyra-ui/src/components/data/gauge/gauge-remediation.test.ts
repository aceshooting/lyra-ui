import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-gauge.js';
import type { LyraGauge, LyraGaugeThreshold } from '../../lr-gauge.js';

for (const shape of ['radial', 'linear', 'ring'] as const) {
  it(`removes label safely from the ${shape} SVG and semantic owner with localized fallback`, async () => {
    const element = await fixture<LyraGauge>(html`<lr-gauge shape=${shape} label="Before" value="42"></lr-gauge>`);
    expect(element.shadowRoot!.querySelector('[part="label"]')?.textContent).to.equal('Before');
    element.removeAttribute('label');
    await element.updateComplete;
    expect(element.label).to.equal('');
    expect(element.shadowRoot!.querySelectorAll('[part="label"]').length).to.equal(0);
    expect(element.shadowRoot!.querySelector('[part="value"]')?.textContent).to.equal('42');
    expect(element.shadowRoot!.querySelectorAll('svg title').length).to.equal(0);
    expect(element.getAttribute('role')).to.equal('meter');
    expect(element.getAttribute('aria-label')).to.equal('Gauge');
    element.strings = { gaugeLabel: 'Localized gauge' };
    await element.updateComplete;
    expect(element.getAttribute('aria-label')).to.equal('Localized gauge');
    element.setAttribute('label', '');
    await element.updateComplete;
    expect(element.label).to.equal('');
    expect(element.shadowRoot!.querySelectorAll('[part="label"]').length).to.equal(0);
    element.setAttribute('label', 'After');
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="label"]')?.textContent).to.equal('After');
    expect(element.getAttribute('aria-label')).to.equal('After');
    element.setAttribute('aria-label', 'Author name');
    element.removeAttribute('label');
    await element.updateComplete;
    expect(element.getAttribute('aria-label')).to.equal('Author name');
  });
}

it('keeps the significant digits of a small value in its caption', async () => {
  const el = await fixture<LyraGauge>(html`<lr-gauge min="0" max="0.001" value="0.0004"></lr-gauge>`);
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent!.trim()).to.equal('0.0004');
});

it('paints its track from --lr-gauge-track-color', async () => {
  const el = await fixture<LyraGauge>(html`<lr-gauge value="40" style="--lr-gauge-track-color: rgb(1, 2, 3)"></lr-gauge>`);
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="track"]')!).stroke).to.equal('rgb(1, 2, 3)');
});

it('respects an authored role set immediately after connection', async () => {
  const parent = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-gauge');
  parent.append(el);
  el.setAttribute('role', 'img');
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('img');
  el.removeAttribute('role');
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('meter');
});

it('keeps an authored role that matches the generated role at the time of the write', async () => {
  const el = await fixture<LyraGauge>(html`<lr-gauge min="0" max="0"></lr-gauge>`);
  expect(el.getAttribute('role')).to.equal('img');
  el.setAttribute('role', 'img');
  el.max = 100;
  el.value = 50;
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('img');
  el.removeAttribute('role');
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('meter');
});

it('keeps a reasserted accessible name after its matching caption is removed', async () => {
  const gauge = await fixture<LyraGauge>(html`<lr-gauge label="CPU" value="40"></lr-gauge>`);
  expect(gauge.getAttribute('aria-label')).to.equal('CPU');
  gauge.setAttribute('aria-label', 'CPU');
  gauge.removeAttribute('label');
  await gauge.updateComplete;
  expect(gauge.getAttribute('aria-label')).to.equal('CPU');

  gauge.removeAttribute('aria-label');
  await gauge.updateComplete;
  expect(gauge.getAttribute('aria-label')).to.equal('Gauge');
});

it('keeps generating its role and name after hydrating its own server-rendered attributes', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement & { setHTMLUnsafe(value: string): void };
  container.setHTMLUnsafe('<lr-gauge value="50" label="CPU" role="meter" aria-label="CPU" data-lr-gauge-generated-role="meter" data-lr-gauge-generated-aria-label="CPU" aria-valuenow="50" aria-valuemin="0" aria-valuemax="100"><template shadowrootmode="open"></template></lr-gauge>');
  const el = container.firstElementChild as LyraGauge;
  await waitUntil(() => el.hasUpdated);
  el.value = NaN;
  el.label = 'Memory';
  await el.updateComplete;
  expect([el.getAttribute('role'), el.getAttribute('aria-label')]).to.deep.equal(['img', 'Memory']);
});

it('keeps a sub-thousandth value readable instead of rounding it to zero', async () => {
  const el = await fixture<LyraGauge>(html`<lr-gauge .value=${0.0004}></lr-gauge>`);
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent).to.equal('0.0004');
});

it('rebuilds its caption observer in the adopted document realm', async () => {
  const gauge = await fixture<LyraGauge>(html`<lr-gauge value="40" label="CPU"></lr-gauge>`);
  const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const frameWindow = iframe.contentWindow! as Window & typeof globalThis;
  const original = frameWindow.ResizeObserver;
  let constructions = 0;
  class FrameResizeObserver {
    constructor(_callback: ResizeObserverCallback) { constructions++; }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  frameWindow.ResizeObserver = FrameResizeObserver as unknown as typeof ResizeObserver;
  try {
    iframe.contentDocument!.body.append(iframe.contentDocument!.adoptNode(gauge));
    await gauge.updateComplete;
    expect(constructions).to.be.greaterThan(0);
  } finally {
    gauge.remove();
    frameWindow.ResizeObserver = original;
  }
});

it('names the meter from its label when the host aria-label is only whitespace', async () => {
  const gauge = await fixture<LyraGauge>(html`<lr-gauge aria-label="   " label="CPU" value="40"></lr-gauge>`);
  expect(gauge.getAttribute('aria-label')).to.equal('CPU');
  gauge.value = Number.NaN;
  gauge.valueText = 'Offline';
  await gauge.updateComplete;
  expect(gauge.getAttribute('aria-label')!.trim()).to.not.equal('');
});

it('survives hostile threshold collections and bounds the rendered ticks', async () => {
  const { proxy, revoke } = Proxy.revocable([] as LyraGaugeThreshold[], {});
  revoke();
  const throwing = [{ at: 10, variant: 'warning' }, { get at(): number { throw new Error('boom'); }, variant: 'danger' }];
  const gauge = await fixture<LyraGauge>(html`<lr-gauge shape="linear" with-thresholds value="50"></lr-gauge>`);
  gauge.thresholds = proxy;
  await gauge.updateComplete;
  expect(gauge.getAttribute('data-effective-variant')).to.equal('brand');
  gauge.thresholds = throwing as LyraGaugeThreshold[];
  await gauge.updateComplete;
  expect(gauge.getAttribute('data-effective-variant')).to.equal('warning');
  gauge.thresholds = Array.from({ length: 5_000 }, (_, index) => ({ at: index / 50, variant: 'success' as const }));
  await gauge.updateComplete;
  expect(gauge.shadowRoot!.querySelectorAll('[part="threshold"]').length).to.be.at.most(100);
  expect((gauge.getAttribute('aria-valuetext') ?? '').length).to.be.below(2_000);
});
