import { expect, fixture, html } from '@open-wc/testing';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import '../../lr-context-meter.js';
import type { LyraContextMeter } from '../../lr-context-meter.js';

const segments = [
  { label: 'Rail', value: 9 },
  { label: 'Road', value: 4 },
  { label: 'Other', value: 3 },
];

expectLocaleFallback('de-DE', ['contextMeterProportionTotal', 'contextMeterProportionSegment']);

it('renders each segment against the observed sum and exposes the breakdown as a group', async () => {
  const el = await fixture<LyraContextMeter>(html`
    <lr-context-meter mode="proportion" total="100" unit="crossings" aria-label="Crossing types"
      with-legend .segments=${segments}></lr-context-meter>
  `);
  const root = el.shadowRoot!;
  const group = root.querySelector('[role="group"]')!;
  expect(group.getAttribute('aria-label')).to.equal('Crossing types');
  expect(root.getElementById(group.getAttribute('aria-describedby')!)?.textContent).to.equal('16 crossings');
  expect(root.querySelectorAll('[role="meter"], [aria-valuenow], [aria-valuemax], [aria-valuetext]').length).to.equal(0);
  expect([...root.querySelectorAll<HTMLElement>('[part="segment"]')].map((band) => parseFloat(band.style.flexBasis)))
    .to.deep.equal([56.25, 25, 18.75]);
  expect([...root.querySelectorAll('[part="legend-value"]')].map((value) => value.textContent)).to.deep.equal(['9', '4', '3']);
  expect([...root.querySelectorAll('[part="legend-percent"]')].map((part) => part.textContent)).to.deep.equal(['56.3%', '25%', '18.8%']);
  expect(group.querySelector('[part="segment-item"]')?.textContent).to.equal('Rail: 9 (56.3%)');
  await expect(el).to.be.accessible();
});

it('formats totals and shares in the effective locale and supports message overrides', async () => {
  const el = await fixture<LyraContextMeter>(html`
    <lr-context-meter mode="proportion" lang="de-DE" unit="Fahrten" .segments=${[
      { label: 'Bahn', value: 1250 }, { label: 'Auto', value: 750 },
    ]} .strings=${{
      contextMeterProportionTotal: '{unit}: {total}',
      contextMeterProportionSegment: '{share} – {label} ({count})',
    }}></lr-context-meter>
  `);
  expect(el.shadowRoot!.querySelector('[role="group"]')?.getAttribute('aria-label')).to.equal('Fahrten: 2.000');
  expect(el.shadowRoot!.querySelector('[part="segment-item"]')?.textContent).to.equal('62,5\u00a0% – Bahn (1.250)');
});

it('keeps an empty track and zero shares for an empty or zero sum', async () => {
  const el = await fixture<LyraContextMeter>(html`
    <lr-context-meter mode="proportion" shape="ring" with-legend .segments=${[
      { label: 'None', value: 0 }, { label: 'Negative', value: -3 }, { label: 'Unavailable', value: Number.NaN },
    ]}></lr-context-meter>
  `);
  const root = el.shadowRoot!;
  expect(root.querySelector('[part="summary"]')?.textContent).to.equal('0');
  expect(root.querySelectorAll('circle[part="segment"]').length).to.equal(0);
  expect([...root.querySelectorAll('[part="legend-percent"]')].map((part) => part.textContent)).to.deep.equal(['0%', '0%', '0%']);
  el.segments = [];
  await el.updateComplete;
  expect(root.querySelector('[part="summary"]')?.textContent).to.equal('0');
});

it('preserves shares when the finite segment values overflow in aggregate', async () => {
  const el = await fixture<LyraContextMeter>(html`
    <lr-context-meter mode="proportion" with-legend .segments=${[
      { label: 'First', value: Number.MAX_VALUE }, { label: 'Second', value: Number.MAX_VALUE },
    ]}></lr-context-meter>
  `);
  expect([...el.shadowRoot!.querySelectorAll('[part="legend-percent"]')].map((part) => part.textContent))
    .to.deep.equal(['50%', '50%']);
});

it('lays out a proportion bar from the inline start in RTL and retains interactive labels', async () => {
  const el = await fixture<LyraContextMeter>(html`
    <lr-context-meter dir="rtl" mode="proportion" interactive .segments=${segments}></lr-context-meter>
  `);
  const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button');
  expect(buttons[0]!.getBoundingClientRect().left).to.be.greaterThan(buttons[1]!.getBoundingClientRect().left);
  expect(buttons[0]!.getAttribute('aria-label')).to.equal('Rail: 9 (56.3%)');
  buttons[0]!.click();
  await el.updateComplete;
  expect(buttons[0]!.getAttribute('aria-pressed')).to.equal('true');
  await expect(el).to.be.accessible();
});

it('reverts to capacity by default and when the proportion attribute is removed', async () => {
  const el = await fixture<LyraContextMeter>(html`
    <lr-context-meter total="100" with-legend .segments=${segments}></lr-context-meter>
  `);
  const root = el.shadowRoot!;
  expect(root.querySelector('[role="meter"]')?.getAttribute('aria-valuenow')).to.equal('16');
  expect(root.querySelectorAll('[part="legend-percent"]').length).to.equal(0);
  el.setAttribute('mode', 'proportion');
  await el.updateComplete;
  expect(root.querySelector('[part="summary"]')?.textContent).to.equal('16');
  el.removeAttribute('mode');
  await el.updateComplete;
  expect(root.querySelector('[role="meter"]')?.getAttribute('aria-valuemax')).to.equal('100');
  expect(root.querySelectorAll('[part="summary"], [part="legend-percent"]').length).to.equal(0);
});

it('formats only the legend with the unrounded painted share and effective locale', async () => {
  const calls: [number, string][] = [];
  const el = await fixture<LyraContextMeter>(html`
    <lr-context-meter lang="de-DE" mode="proportion" with-legend interactive
      .strings=${{ contextMeterUsedOfTotal: '{used} of {total} used', contextMeterSegmentLabel: '{label}: {count}' }}
      .segments=${[
      { label: 'Rare', value: 1 }, { label: 'Common', value: 199 },
    ]} .proportionFormatter=${(share: number, { locale }: { locale: string }) => {
      calls.push([share, locale]);
      const format = new Intl.NumberFormat(locale, { style: 'percent' });
      return share > 0 && share < 0.01 ? `<${format.format(0.01)}` : format.format(share);
    }}></lr-context-meter>
  `);
  const root = el.shadowRoot!;
  const percentages = () => [...root.querySelectorAll('[part="legend-percent"]')].map(part => part.textContent);
  const localPercent = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1 });
  expect(calls).to.deep.equal([[0.005, 'de-DE'], [0.995, 'de-DE']]);
  expect(percentages()).to.deep.equal(['<1 %', '100 %']);
  expect(root.querySelector('[part="segment"]')?.getAttribute('aria-label')).to.include(localPercent.format(0.005));
  el.mode = 'capacity';
  el.total = 100;
  el.legendDisplay = 'label-percent';
  calls.length = 0;
  await el.updateComplete;
  expect(calls).to.deep.equal([[0.01, 'de-DE'], [0.99, 'de-DE']]);
  el.proportionFormatter = () => { throw new Error('formatter failed'); };
  await el.updateComplete;
  expect(percentages()).to.deep.equal(['1 %', '99 %']);
  el.proportionFormatter = undefined;
  await el.updateComplete;
  expect(percentages()).to.deep.equal(['1 %', '99 %']);
});
