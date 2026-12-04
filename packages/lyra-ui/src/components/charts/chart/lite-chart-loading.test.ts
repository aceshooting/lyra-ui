import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from '../../lr-lite-chart.js';

const labels = ['a', 'b'];
const datasets = [{ label: 'S', data: [1, 2] }];

describe('lr-lite-chart loading', () => {
  it('shows a plot-sized skeleton, sets aria-busy and drops the marks', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${labels} .datasets=${datasets} height="200px" loading></lr-lite-chart>`);
    expect(el.getAttribute('aria-busy')).to.equal('true');
    const block = el.shadowRoot!.querySelector<HTMLElement>('[part="loading"]')!;
    expect(block.getAttribute('aria-hidden')).to.equal('true');
    expect(el.shadowRoot!.querySelector('svg') === null).to.equal(true);
    expect(block.getBoundingClientRect().height).to.be.at.least(199);
  });

  it('keeps the chart height when the data view arrives', async () => {
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart .labels=${labels} .datasets=${datasets} height="200px" loading></lr-lite-chart>`);
    const before = el.getBoundingClientRect().height;
    el.loading = false;
    await el.updateComplete;
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(el.shadowRoot!.querySelector('svg')).to.not.equal(null);
    expect(Math.abs(el.getBoundingClientRect().height - before)).to.be.lessThan(2);
  });
});
