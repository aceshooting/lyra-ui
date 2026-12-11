import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-bar-chart.js';
import type { LyraChart } from './chart.class.js';

async function snapshotHeight(el: LyraChart): Promise<number> {
  const image = new Image();
  image.src = await el.snapshotPng({ width: 320, height: 100, includeLegend: true });
  await image.decode();
  return image.naturalHeight;
}

function styled(rule: string): HTMLStyleElement {
  const style = document.createElement('style');
  style.textContent = rule;
  document.head.append(style);
  return style;
}

const chart = () => fixture<LyraChart>(html`<lr-bar-chart class="snapshot-legend-styles" without-animation legend-position="bottom"
  .labels=${['Q1']} .datasets=${[{ label: 'Passengers', color: '#f01e3c', data: [4] }, { label: 'Cargo', color: '#22b658', data: [7] }]}></lr-bar-chart>`);

describe('chart snapshot legend under author styles', () => {
  it('leaves a legend the page hides out of the composed snapshot', async () => {
    const el = await chart();
    expect(await snapshotHeight(el)).to.be.greaterThan(100);
    const style = styled('.snapshot-legend-styles::part(legend) { visibility: hidden; }');
    try {
      expect(await snapshotHeight(el)).to.equal(100);
    } finally {
      style.remove();
    }
  });

  it('still composes the legend when the page collapses the entry font to zero', async () => {
    const el = await chart();
    const style = styled('.snapshot-legend-styles::part(legend-item) { font-size: 0; line-height: normal; }');
    try {
      expect(getComputedStyle(el.shadowRoot!.querySelector('[part~="legend-item"]')!).fontSize).to.equal('0px');
      expect(await snapshotHeight(el)).to.be.greaterThan(100);
    } finally {
      style.remove();
    }
  });
});
